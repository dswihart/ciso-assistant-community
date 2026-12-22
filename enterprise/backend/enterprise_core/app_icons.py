"""Icons for the installed web app (home screen, splash screen), drawn from the client logo.

Phones need square, opaque PNG files of fixed sizes, while a logo can have any
shape and any of the accepted upload formats.
"""

import base64
import io

import structlog
from django.core.cache import cache
from PIL import Image, ImageOps

from core.utils import sha256

logger = structlog.get_logger(__name__)

# name: (size in pixels, largest share of the icon the logo's diagonal may take;
# None fits the logo to the sides instead)
VARIANTS: dict[str, tuple[int, float | None]] = {
    "192": (192, None),
    "512": (512, None),
    # Android crops maskable icons to a circle of 80% of the width at worst
    "512-maskable": (512, 0.8),
    # iOS
    "180": (180, None),
}

SIDE_SHARE = 0.84
SVG_RENDER_SIZE = 1024
MAX_SVG_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 40_000_000
CACHE_TIMEOUT = 24 * 60 * 60
# Bump when the drawing changes, so that installed apps fetch the icons again
DRAWING_VERSION = "1"

LIGHT_BACKGROUND = (255, 255, 255)
DARK_BACKGROUND = (15, 22, 36)


def _open_svg(data: bytes) -> Image.Image:
    import pypdfium2
    from weasyprint import HTML
    from weasyprint.urls import URLFetcher

    if len(data) > MAX_SVG_BYTES:
        raise ValueError("SVG too large")

    source = "data:image/svg+xml;base64," + base64.b64encode(data).decode("ascii")

    # An SVG can point at files or other hosts: only what stands in it is read.
    only_embedded = URLFetcher(allowed_protocols=("data",), allow_redirects=False)

    html = (
        f"<style>@page{{size:{SVG_RENDER_SIZE}px;margin:0}}body{{margin:0}}"
        f"img{{display:block;width:{SVG_RENDER_SIZE}px;height:{SVG_RENDER_SIZE}px;"
        f'object-fit:contain}}</style><img src="{source}">'
    )
    pdf = HTML(string=html, url_fetcher=only_embedded).write_pdf()
    document = pypdfium2.PdfDocument(pdf)
    try:
        # A CSS pixel is 0.75 PDF points
        bitmap = document[0].render(scale=4 / 3, fill_color=(0, 0, 0, 0))
        return bitmap.to_pil().convert("RGBA")
    finally:
        document.close()


def _open(data: bytes, mime_type: str) -> Image.Image:
    if mime_type == "image/svg+xml":
        image = _open_svg(data)
    else:
        image = Image.open(io.BytesIO(data))
        if image.width * image.height > MAX_PIXELS:
            raise ValueError("Image too large")
        image = ImageOps.exif_transpose(image).convert("RGBA")
    # Transparent margins would make the logo needlessly small
    box = image.getchannel("A").getbbox()
    if box is None:
        raise ValueError("Empty image")
    return image.crop(box)


def _background(image: Image.Image) -> tuple[int, int, int]:
    """The logo's own background if it has one, else the one it can be seen on."""
    corners = [
        image.getpixel((x, y))
        for x in (0, image.width - 1)
        for y in (0, image.height - 1)
    ]
    if all(corner[3] == 255 for corner in corners) and len(set(corners)) == 1:
        return corners[0][:3]
    small = image.copy()
    small.thumbnail((64, 64))
    histogram = small.convert("L").histogram(mask=small.getchannel("A"))
    total = sum(histogram)
    lightness = (
        sum(level * count for level, count in enumerate(histogram)) / total
        if total
        else 0
    )
    return DARK_BACKGROUND if lightness > 200 else LIGHT_BACKGROUND


def draw_icon(data: bytes, mime_type: str, variant: str) -> bytes:
    size, diagonal_share = VARIANTS[variant]
    image = _open(data, mime_type)
    if diagonal_share is None:
        scale = size * SIDE_SHARE / max(image.size)
    else:
        diagonal = (image.width**2 + image.height**2) ** 0.5
        scale = size * diagonal_share / diagonal
    logo = image.resize(
        (max(1, int(image.width * scale)), max(1, int(image.height * scale))),
        Image.Resampling.LANCZOS,
    )
    icon = Image.new("RGB", (size, size), _background(image))
    icon.paste(logo, ((size - logo.width) // 2, (size - logo.height) // 2), logo)
    output = io.BytesIO()
    icon.save(output, "PNG", optimize=True)
    return output.getvalue()


def icon_version(settings) -> str | None:
    """Changes with the logo; None when there is no image to draw icons from."""
    image_hash = settings.logo_hash or settings.favicon_hash
    return f"{DRAWING_VERSION}-{image_hash[:16]}" if image_hash else None


def get_icon(settings, variant: str) -> str | None:
    """The icon as base64 PNG, from the logo or else the favicon."""
    for field in ("logo", "favicon"):
        encoded = getattr(settings, f"{field}_base64")
        if not encoded:
            continue
        key = f"app-icon-{DRAWING_VERSION}-{sha256(encoded.encode())}-{variant}"
        icon = cache.get(key)
        if icon is None:
            try:
                drawn = draw_icon(
                    base64.b64decode(encoded),
                    getattr(settings, f"{field}_mime_type"),
                    variant,
                )
                icon = base64.b64encode(drawn).decode("ascii")
            except Exception as e:
                logger.warning("Could not draw the app icon", field=field, error=str(e))
                # Remembered too: a broken image must not be retried on every request
                icon = ""
            cache.set(key, icon, CACHE_TIMEOUT)
        if icon:
            return icon
    return None
