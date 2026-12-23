"""Makes the test media. Run from this folder with Pillow and ffmpeg installed.

counter.mp4 / counter.webm: 6 s at 30 fps. The top row of blocks spells the frame number in binary,
so a test can read exactly which frame is on screen. Both files and the photo carry a fake place and
camera name, which must never reach an export.
"""
import subprocess
from PIL import Image, ImageDraw

W, H, BITS, FRAMES = 160, 288, 8, 180
frames = b""
for n in range(FRAMES):
    image = Image.new("RGB", (W, H), (60, 90, 70))
    draw = ImageDraw.Draw(image)
    for bit in range(BITS):
        shade = 235 if n >> bit & 1 else 20
        draw.rectangle([bit * 20, 0, bit * 20 + 19, 39], fill=(shade,) * 3)
    # Something big moves fast around 4 s, so the liveliest moment is known.
    x = (n // 8 % 2) * 70 if 105 <= n <= 135 else 20
    draw.ellipse([x, 60, x + 90, 270], fill=(230, 170, 130))
    frames += image.tobytes()
SOURCE = ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-"]
TAGS = ["-metadata", "location=+12.3456-098.7654/", "-metadata", "comment=SecretCam-7f3a"]
for name, codec in {
    "counter.mp4": ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "30", "-crf", "20", "-movflags", "use_metadata_tags"],
    "counter.webm": ["-c:v", "libvpx", "-b:v", "600k", "-g", "30"],
}.items():
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *SOURCE, *codec, *TAGS, name], input=frames, check=True)

photo = Image.new("RGB", (600, 400), (40, 60, 200))
ImageDraw.Draw(photo).rectangle([0, 0, 599, 60], fill=(220, 40, 40))
exif = Image.Exif()
exif[0x0110] = "SecretCam-7f3a"
exif[0x0112] = 6  # Stored lying on its side, as phones do.
exif.get_ifd(0x8825).update({1: "N", 2: (12.0, 34.0, 56.0), 3: "W", 4: (98.0, 7.0, 6.0)})
photo.save("sideways.jpg", exif=exif)
