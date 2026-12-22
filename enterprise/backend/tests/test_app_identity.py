import base64
import io

import pytest
from django.core.cache import cache
from django.core.files.base import ContentFile
from PIL import Image
from rest_framework.test import APIClient

from enterprise_core.app_icons import DARK_BACKGROUND, LIGHT_BACKGROUND, draw_icon
from enterprise_core.apps import startup as enterprise_startup
from enterprise_core.models import ClientSettings

SVG = (
    b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">'
    b'<rect width="200" height="100" rx="20" fill="#cc0000"/></svg>'
)


def picture(size=(400, 100), color=(200, 0, 0, 255), box=None, kind="PNG"):
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    image.paste(color, box or (0, 0, *size))
    output = io.BytesIO()
    (image.convert("RGB") if kind == "JPEG" else image).save(output, kind)
    return output.getvalue()


def opened(data):
    return Image.open(io.BytesIO(data))


@pytest.fixture(autouse=True)
def media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    cache.clear()


@pytest.fixture
def client_settings(db, app_config):
    enterprise_startup(sender=None)
    return ClientSettings.objects.get()


@pytest.mark.parametrize(
    "variant,size", [("180", 180), ("192", 192), ("512", 512), ("512-maskable", 512)]
)
@pytest.mark.parametrize(
    "data,mime_type",
    [
        (picture(), "image/png"),
        (picture(kind="JPEG"), "image/jpeg"),
        (picture(kind="WEBP"), "image/webp"),
        (picture((32, 32), kind="ICO"), "image/x-icon"),
        (SVG, "image/svg+xml"),
    ],
    ids=["png", "jpeg", "webp", "ico", "svg"],
)
def test_every_format_becomes_a_square_opaque_png(data, mime_type, variant, size):
    icon = opened(draw_icon(data, mime_type, variant))
    assert (icon.format, icon.mode, icon.size) == ("PNG", "RGB", (size, size))
    red, green, blue = icon.getpixel((size // 2, size // 2))
    assert red > 150 and green < 60 and blue < 60


def test_a_maskable_icon_keeps_the_logo_in_the_safe_circle():
    # A cross reaches all four sides and leaves the corners transparent
    image = Image.new("RGBA", (400, 200), (0, 0, 0, 0))
    image.paste((200, 0, 0, 255), (0, 80, 400, 120))
    image.paste((200, 0, 0, 255), (180, 0, 220, 200))
    output = io.BytesIO()
    image.save(output, "PNG")
    data = output.getvalue()
    icon = opened(draw_icon(data, "image/png", "512-maskable"))
    for x in range(512):
        for y in range(0, 512, 4):
            if (x - 256) ** 2 + (y - 256) ** 2 > (0.41 * 512) ** 2:
                assert icon.getpixel((x, y)) == LIGHT_BACKGROUND


def test_the_background_keeps_the_logo_visible():
    white = picture(color=(255, 255, 255, 255), box=(20, 20, 380, 80))
    # The margins are cut off, so give the logo a transparent corner
    image = opened(white).convert("RGBA")
    image.putpixel((20, 20), (0, 0, 0, 0))
    output = io.BytesIO()
    image.save(output, "PNG")
    assert opened(draw_icon(output.getvalue(), "image/png", "192")).getpixel(
        (0, 0)
    ) == (DARK_BACKGROUND)
    own = opened(draw_icon(picture(color=(1, 2, 3, 255)), "image/png", "192"))
    assert own.getpixel((0, 0)) == (1, 2, 3)


def test_an_svg_cannot_load_anything(monkeypatch, tmp_path):
    import socket

    secret = tmp_path / "secret.png"
    secret.write_bytes(picture((100, 100), (0, 0, 255, 255)))
    monkeypatch.setattr(
        socket, "create_connection", lambda *a, **k: pytest.fail("network used")
    )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<rect width="100" height="100" fill="#cc0000"/>'
        f'<image href="{secret.as_uri()}" width="100" height="100"/>'
        '<image href="http://localhost:9/x.png" width="100" height="100"/></svg>'
    )
    icon = opened(draw_icon(svg.encode(), "image/svg+xml", "192"))
    red, green, blue = icon.getpixel((96, 96))
    assert red > 150 and green < 60 and blue < 60


def test_without_branding_there_is_no_icon(client_settings):
    client = APIClient()
    assert client.get("/api/client-settings/app-identity/").json() == {
        "name": "",
        "icon_version": None,
    }
    assert client.get("/api/client-settings/app-icon/192/").status_code == 404


def test_name_and_logo_are_used(client_settings):
    client_settings.name = "Acme"
    client_settings.logo.save("logo.png", ContentFile(picture()))
    client = APIClient()
    identity = client.get("/api/client-settings/app-identity/").json()
    assert identity["name"] == "Acme" and identity["icon_version"]
    answer = client.get("/api/client-settings/app-icon/512/").json()
    assert answer["mime_type"] == "image/png"
    assert opened(base64.b64decode(answer["data"])).size == (512, 512)
    assert client.get("/api/client-settings/app-icon/513/").status_code == 404

    client_settings.logo.save("logo.png", ContentFile(picture(color=(0, 9, 0, 255))))
    again = client.get("/api/client-settings/app-identity/").json()
    assert again["icon_version"] != identity["icon_version"]


def test_a_broken_logo_falls_back_to_the_favicon(client_settings):
    client_settings.logo.save("logo.png", ContentFile(b"\x89PNG broken"))
    assert APIClient().get("/api/client-settings/app-icon/192/").status_code == 404
    client_settings.favicon.save("favicon.png", ContentFile(picture((64, 64))))
    assert APIClient().get("/api/client-settings/app-icon/192/").status_code == 200


def test_hidden_branding_is_for_signed_in_people(client_settings, admin):
    from knox.models import AuthToken

    client_settings.name = "Acme"
    client_settings.show_images_unauthenticated = False
    client_settings.logo.save("logo.png", ContentFile(picture()))
    visitor = APIClient()
    assert visitor.get("/api/client-settings/app-identity/").json() == {
        "name": "",
        "icon_version": None,
    }
    assert visitor.get("/api/client-settings/app-icon/192/").status_code == 404

    person = APIClient()
    person.credentials(
        HTTP_AUTHORIZATION=f"Token {AuthToken.objects.create(user=admin)[1]}"
    )
    assert person.get("/api/client-settings/app-identity/").json()["name"] == "Acme"
    assert person.get("/api/client-settings/app-icon/192/").status_code == 200
