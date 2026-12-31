Synthetic MPEG-TS segments of one second, for the tests of `measurement/`. Their
extension is not `.ts` because that is TypeScript here. They were made with:

```sh
ffmpeg -f lavfi -i testsrc2=size=1280x720:rate=10:duration=1 -c:v libx264 -preset veryslow -crf 45 -pix_fmt yuv420p -an -f mpegts 720p.mpegts
ffmpeg -f lavfi -i testsrc2=size=1920x1080:rate=10:duration=1 -c:v libx264 -preset veryslow -crf 45 -pix_fmt yuv420p -an -f mpegts 1080p.mpegts
```

Never add captured video: this repository is public.
