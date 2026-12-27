"""Service-layer errors, kept free of any web-framework coupling.

Routes/handlers translate these into HTTP responses; services stay agnostic.
"""


class DomainError(Exception):
    """Base of every error a service raises on purpose; its message is safe to show the caller."""


class NotFoundError(DomainError):
    """A requested resource does not exist or is not visible to the caller.

    Used for private resources (brews, tastings): an ownership failure raises
    this rather than a distinct "forbidden", so the API does not leak the
    existence of other users' resources.
    """


class ForbiddenError(DomainError):
    """The resource is visible to the caller but they may not modify it.

    Used for shared resources (beans): everyone can read them, but only the
    owner (or an admin) may edit or delete, so a 403 is the honest answer.
    """


class ConflictError(DomainError):
    """The request clashes with the current state of the data.

    Used for roasters: a duplicate name, or deleting one that beans still
    reference (it must be merged away instead).
    """


class UnprocessableError(DomainError):
    """The request is well-formed but references data that does not fit together.

    Used for cross-field constraints only checkable against the database — e.g. a
    brew that names a lot belonging to a different bean. Maps to a 422.
    """


class BadRequestError(DomainError):
    """The request is valid in form but refused because of who is asking.

    Used for the admin self-lockout guard: an admin may not demote or deactivate their own
    account. Maps to a 400.
    """
