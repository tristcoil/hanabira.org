"""Local single-user identity for the self-hosted build.

There is no authentication. Every request belongs to one static local user,
whose id is "testUserId": the id the develop-branch (v0.3.x) self-hosted
build wrote all user data under, so an existing ./user_db
keeps its data. The Authorization header is ignored.
"""

from functools import wraps

from flask import g, request

STATIC_USER = {
    "sub": "testUserId",
    "name": "testUserName",
    "nickname": "testUserName",
    "email": "user@localhost",
}


def resolve_user(token=None):
    """The user a request acts as: always the static local user.

    `token` (the bearer token, if the client sent one) is ignored. It is passed
    only so tests can simulate several users by patching this function.
    """
    return dict(STATIC_USER)


def token_required(f):
    """Attach the local user to the request as g.user. Checks nothing.

    Every route that works with per-user data is decorated with it.
    """

    @wraps(f)
    def decorated(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        token = header[7:].strip() if header[:7].lower() == "bearer " else None
        g.user = resolve_user(token)
        return f(*args, **kwargs)

    return decorated
