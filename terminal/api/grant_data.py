"""Give the organization's roles access to the HIVRA Data source, once.

The terminal lets a member read an organization source only through a role that already has
access to it, and its admin page cannot list a source's panels (to grant them) until it can read
it. So a fresh source is ungrantable from the UI. This writes the source-level grant with an empty
panel list for each named role, only when the role has no row for the source yet: the panels
themselves are then chosen in Admin → Roles and Access, and a later start never overwrites that.
Usage: python grant_data.py "<entity uuid>" "HIVRA Data" "Agent User" ["Other role" ...]
"""

import asyncio
import sys
from uuid import UUID

from sqlalchemy import select

from api import database, models


async def main(entity_uuid: str, source_name: str, roles: list[str]) -> None:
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
            if existing is not None:
                print(f"[terminal] grant: {name} already has a row for {source_name} ({existing.access})", flush=True)
                continue
            db.add(models.RoleBackend(role_uuid=role.uuid, backend_uuid=source.uuid, access="access", widgets=[], templates=[]))
            print(f"[terminal] grant: {name} -> {source_name} (choose its panels in Admin)", flush=True)
        await db.commit()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3:]))
