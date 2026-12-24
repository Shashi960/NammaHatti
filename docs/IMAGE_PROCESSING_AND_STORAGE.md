# NammaPete — Image Processing & Storage Pipeline

- **Processor (`lib/imagePipeline.ts` using `sharp`):** Validates max 10 MB upload, magic bytes (`JPEG`/`PNG`/`WebP`), and 40 MP decoded pixel cap; strips all EXIF/GPS metadata; resizes to `<=1280x1280` WebP (quality `80%`) plus `320x320` WebP thumbnail; computes SHA-256 hash; stores via `lib/uploads.ts` (`visibility: 'private'`).
- **Privacy:** Customer reference photos stay private and are never auto-published to `MasterProduct` without explicit Admin `authorizePublicImageReuse: true`.
