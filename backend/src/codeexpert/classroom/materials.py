"""Materials of a section: links, texts and uploaded files (ADR-0028).

What a teacher may upload is decided here, from the name and the first bytes,
never from the browser's Content-Type. The size limit is the route's.
"""

import logging
from pathlib import PurePosixPath
from urllib.parse import urlsplit

from codeexpert.accounts import Account
from codeexpert.classroom.models import (
    Material,
    MaterialFile,
    MaterialKind,
    Section,
)
from codeexpert.classroom.service import (
    classroom_of_teacher,
    new_id,
    not_found,
    now_iso,
    section_position,
)
from codeexpert.classroom.store import ClassroomStore
from codeexpert.errors import ValidationFailedError

logger = logging.getLogger(__name__)

# What a teacher may upload, by extension, and the type it is served as. The
# type comes from this table, never from the browser, and the first bytes must
# agree with it: a page renamed `.pdf` is refused, not served (docs/adr/0028).
_ZIP, _PDF = b"PK\x03\x04", b"%PDF-"
_OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # .ppt and .doc
_TEXT = None  # must decode as UTF-8 instead
FILE_TYPES: dict[str, tuple[str, tuple[bytes, ...] | None]] = {
    "pdf": ("application/pdf", (_PDF,)),
    "pptx": (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        (_ZIP,),
    ),
    "ppt": ("application/vnd.ms-powerpoint", (_OLE,)),
    "odp": ("application/vnd.oasis.opendocument.presentation", (_ZIP,)),
    "docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        (_ZIP,),
    ),
    "png": ("image/png", (b"\x89PNG\r\n\x1a\n",)),
    "jpg": ("image/jpeg", (b"\xff\xd8\xff",)),
    "jpeg": ("image/jpeg", (b"\xff\xd8\xff",)),
    "txt": ("text/plain; charset=utf-8", _TEXT),
    "c": ("text/plain; charset=utf-8", _TEXT),
    "h": ("text/plain; charset=utf-8", _TEXT),
}


def _material(
    section: Section, store: ClassroomStore, title: str, kind: MaterialKind, **fields
) -> Material:
    return Material(
        id=new_id(),
        classroom_id=section.classroom_id,
        section_id=section.id,
        title=title,
        kind=kind,
        position=section_position(store, section.id),
        created_at=now_iso(),
        **fields,
    )


def add_link(
    store: ClassroomStore, section: Section, title: str, url: str, body: str = ""
) -> Material:
    """A link to slides, a video or a page elsewhere. Only http and https."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise ValidationFailedError("The link must start with http:// or https://.")
    material = _material(section, store, title, MaterialKind.LINK, url=url.strip(), body=body)
    store.create_material(material)
    return material


def add_text(store: ClassroomStore, section: Section, title: str, body: str) -> Material:
    """A note written in the platform: instructions, a summary, a reading guide."""
    if not body.strip():
        raise ValidationFailedError("Write the text of the material.")
    material = _material(section, store, title, MaterialKind.TEXTO, body=body)
    store.create_material(material)
    return material


def file_type(filename: str, data: bytes) -> str:
    """The content type to serve this upload as, or a refusal saying what is accepted."""
    extension = PurePosixPath(filename).suffix.lower().lstrip(".")
    known = FILE_TYPES.get(extension)
    accepted = ", ".join(sorted(FILE_TYPES))
    if known is None:
        raise ValidationFailedError(f"Files of this type are not accepted. Accepted: {accepted}.")
    content_type, signatures = known
    if signatures is None:
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            raise ValidationFailedError("A text file must be UTF-8.") from None
    elif not data.startswith(signatures):
        raise ValidationFailedError(f"The file's content is not a valid .{extension}.")
    return content_type


def add_file(
    store: ClassroomStore, section: Section, title: str, filename: str, data: bytes
) -> Material:
    """An uploaded file: slides, a PDF, an image. The size limit is the route's."""
    if not data:
        raise ValidationFailedError("The file is empty.")
    name = PurePosixPath(filename.replace("\\", "/")).name.strip() or "arquivo"
    content_type = file_type(name, data)
    material = _material(
        section,
        store,
        title or name,
        MaterialKind.ARQUIVO,
        file=MaterialFile(name=name, content_type=content_type, size=len(data)),
    )
    store.create_material(material, data)
    logger.info(
        "File material %s (%d bytes) added to section %s", material.id, len(data), section.id
    )
    return material


def material_for(store: ClassroomStore, material_id: str, account: Account) -> Material:
    """The material, if the account runs its class or is enrolled in it."""
    material = store.get_material(material_id)
    if material is None:
        raise not_found("Material", material_id)
    classroom = store.get_classroom(material.classroom_id)
    if classroom is None or (
        classroom.teacher_id != account.id and not store.is_enrolled(classroom.id, account.id)
    ):
        raise not_found("Material", material_id)
    return material


def delete_material(store: ClassroomStore, material_id: str, teacher: Account) -> None:
    material = store.get_material(material_id)
    if material is None:
        raise not_found("Material", material_id)
    classroom_of_teacher(store, material.classroom_id, teacher)
    store.delete_material(material_id)
