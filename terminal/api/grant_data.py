"""Give the organization's roles access to the HIVRA Data source, once.

The terminal lets a member read an organization source only through a role that already has
access to it, and its admin page cannot list a source's panels (to grant them) until it can read
it. So a fresh source is ungrantable from the UI. This writes the source-level grant with an empty
panel list for each named role, only when the role has no row for the source yet: the panels
themselves are then chosen in Admin → Roles and Access, and a later start never overwrites that.
Usage: python grant_data.py "<entity uuid>" "HIVRA Data" "Agent User" ["Other role" ...]
"""

import asyncio
import json
import sys
import urllib.request
from uuid import UUID

from sqlalchemy import select

from api import database, models


async def main(entity_uuid: str, source_name: str, roles: list[str], widget_ids: list[str]) -> None:
    entity = UUID(entity_uuid)
    async with database.AsyncWriteSessionLocal.session() as db:
        source = (
            await db.execute(
                select(models.ApiSource).where(
                    models.ApiSource.entity_uuid == entity, models.ApiSource.name == source_name
                )
            )
        ).scalars().first()
        if source is None:
            print(f"[terminal] grant: no source named {source_name}", flush=True)
            return
        for name in roles:
            role = (
                await db.execute(
                    select(models.Role).where(
                        models.Role.entity_uuid == entity,
                        models.Role.name == name,
                        models.Role.deleted_at.is_(None),
                    )
                )
            ).scalars().first()
            if role is None:
                print(f"[terminal] grant: no role named {name}", flush=True)
                continue
            existing = (
                await db.execute(
                    select(models.RoleBackend).where(
                        models.RoleBackend.role_uuid == role.uuid,
                        models.RoleBackend.backend_uuid == source.uuid,
                    )
                )
            ).scalars().first()
            if existing is None:
                existing = models.RoleBackend(role_uuid=role.uuid, backend_uuid=source.uuid, access="access", widgets=[], templates=[])
                db.add(existing)
                print(f"[terminal] grant: {name} -> {source_name}", flush=True)
            elif existing.access != "access":
                # An admin set this role to No Access on purpose: leave it alone.
                print(f"[terminal] grant: {name} has No Access to {source_name}; left as is", flush=True)
                continue
            # Every panel the engine offers that this role has no entry for yet gets Access. A panel
            # an admin switched off keeps its entry (No Access) and is never turned back on.
            have = {w.get("widgetId") for w in existing.widgets or [] if isinstance(w, dict)}
            new = [{"widgetId": wid, "access": "access"} for wid in widget_ids if wid not in have]
            if new:
                existing.widgets = [*(existing.widgets or []), *new]
                print(f"[terminal] grant: {name} +{len(new)} panels of {source_name}", flush=True)
        await db.commit()


def engine_widget_ids(url: str) -> list[str]:
    try:
        with urllib.request.urlopen(url.rstrip("/") + "/widgets.json", timeout=60) as r:
            return list(json.load(r))
    except Exception as exc:  # the engine may still be starting: grant again on the next start
        print(f"[terminal] grant: could not read the engine's panels ({exc})", flush=True)
        return []


if __name__ == "__main__":
    # argv: entity uuid, source name, engine url, role names...
    asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[4:], engine_widget_ids(sys.argv[3])))
