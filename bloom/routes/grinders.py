"""Grinder routes: reads for any user, writes for admins (decision 5)."""

from fastapi import APIRouter, Response, status

from bloom.core.dependencies import AdminUser, CurrentUser, DbSession
from bloom.schemas.lookups import GrinderCreate, GrinderRead, GrinderUpdate
from bloom.services import lookups_service

router = APIRouter(prefix="/grinders", tags=["grinders"])


@router.get("", response_model=list[GrinderRead])
def list_grinders(db: DbSession, _user: CurrentUser) -> list[GrinderRead]:
    """List all grinders, archived ones included (`is_active` false). Any authenticated user."""
    return lookups_service.list_grinders(db)


@router.get("/{grinder_id}", response_model=GrinderRead)
def get_grinder(grinder_id: int, db: DbSession, _user: CurrentUser) -> GrinderRead:
    """Get a grinder by id. Any authenticated user."""
    return lookups_service.get_grinder(db, grinder_id)


@router.post("", response_model=GrinderRead, status_code=status.HTTP_201_CREATED)
def create_grinder(data: GrinderCreate, db: DbSession, _admin: AdminUser) -> GrinderRead:
    """Register a grinder (shared lookup data). Admin only."""
    return lookups_service.create_grinder(db, data)


@router.patch("/{grinder_id}", response_model=GrinderRead)
def update_grinder(grinder_id: int, data: GrinderUpdate, db: DbSession, _admin: AdminUser) -> GrinderRead:
    """Edit a grinder, or archive / unarchive it with `is_active`. Admin only."""
    return lookups_service.update_grinder(db, grinder_id, data)


@router.delete("/{grinder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_grinder(grinder_id: int, db: DbSession, _admin: AdminUser) -> Response:
    """Delete a grinder. Admin only; any brew or recipe that used it keeps its data, unlinked."""
    lookups_service.delete_grinder(db, grinder_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
