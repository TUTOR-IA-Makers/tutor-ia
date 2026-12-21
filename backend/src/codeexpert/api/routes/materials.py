"""Materials of a section: links, texts and uploaded files (docs/adr/0028).

The upload is the raw request body, checked against the size limit while it is
read. Downloads are for the class's teacher and its students only.
"""

from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.concurrency import run_in_threadpool

from codeexpert.api import classroom_views as views
from codeexpert.api.classroom_schemas import (
    MaterialCreate,
    MaterialView,
)
from codeexpert.api.deps import (
    ClassroomStoreDep,
    CurrentAccount,
    CurrentTeacher,
    SettingsDep,
    require_web_client,
)
from codeexpert.classroom import (
    MaterialKind,
    materials,
)
from codeexpert.classroom import service as classes
from codeexpert.errors import (
    NotFoundError,
    PayloadTooLargeError,
)

router = APIRouter(prefix="/api/v1", tags=["classroom"], dependencies=[Depends(require_web_client)])


# ── Materials ─────────────────────────────────────────────────────────────────


@router.post(
    "/sections/{section_id}/materials",
    status_code=status.HTTP_201_CREATED,
    response_model=MaterialView,
)
def create_material(
    section_id: str, body: MaterialCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> MaterialView:
    """A link or a text at the end of the section."""
    section = classes.section_of_teacher(store, section_id, teacher)
    if body.kind is MaterialKind.LINK:
        material = materials.add_link(store, section, body.title, body.url or "", body.body)
    else:
        material = materials.add_text(store, section, body.title, body.body)
    return views.material_view(material)


@router.post(
    "/sections/{section_id}/materials/files",
    status_code=status.HTTP_201_CREATED,
    response_model=MaterialView,
)
async def upload_material(
    section_id: str,
    request: Request,
    store: ClassroomStoreDep,
    teacher: CurrentTeacher,
    settings: SettingsDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    title: Annotated[str, Query(max_length=200)] = "",
) -> MaterialView:
    """Upload a file to the section: the request body is the file itself.

    The raw body and not a multipart form: no new dependency, and the size is
    checked while reading, so an oversized upload is cut off at the limit
    instead of being held in memory first. The type is judged from the name
    and the first bytes, never from the browser's Content-Type.
    """
    section = await run_in_threadpool(classes.section_of_teacher, store, section_id, teacher)
    limit = settings.material_max_bytes
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > limit:
            raise PayloadTooLargeError(f"The file is larger than {limit // (1024 * 1024)} MB.")
    material = await run_in_threadpool(
        materials.add_file, store, section, title.strip(), filename, bytes(data)
    )
    return views.material_view(material)


# Shown in the browser; the rest are downloaded. Nothing that renders as a page
# is accepted at all (see `materials.FILE_TYPES`).
_INLINE_TYPES = ("application/pdf", "image/", "text/plain")


@router.get("/materials/{material_id}/file")
def material_file(material_id: str, store: ClassroomStoreDep, account: CurrentAccount) -> Response:
    """The uploaded file, for the teacher of the class and its students."""
    material = materials.material_for(store, material_id, account)
    data = store.material_file(material.id) if material.file else None
    if material.file is None or data is None:
        raise NotFoundError(f"Material '{material_id}' has no file.")
    inline = material.file.content_type.startswith(_INLINE_TYPES)
    fallback = material.file.name.encode("ascii", "replace").decode().replace('"', "")
    disposition = (
        f'{"inline" if inline else "attachment"}; filename="{fallback}"; '
        f"filename*=UTF-8''{quote(material.file.name)}"
    )
    headers = {
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        # Private: a class's slides are not for shared caches.
        "Cache-Control": "private, max-age=300",
    }
    if material.file.content_type != "application/pdf":
        # Browsers' PDF viewers do not run in a sandboxed document; nothing else needs scripts.
        headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src 'self'"
    return Response(content=data, media_type=material.file.content_type, headers=headers)


@router.delete("/materials/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_material(material_id: str, store: ClassroomStoreDep, teacher: CurrentTeacher) -> None:
    materials.delete_material(store, material_id, teacher)
