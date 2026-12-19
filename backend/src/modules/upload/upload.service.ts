import { Injectable, BadRequestException } from '@nestjs/common';
import { extname } from 'path';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../../database/supabase.service';

const ALLOWED_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const BUCKET = 'menu-images';

interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

/**
 * UploadService - Business logic for file uploads
 *
 * Single Responsibility: Handle file validation, storage upload, and URL generation.
 * Controller only handles HTTP concerns (file interception, response).
 */
@Injectable()
export class UploadService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Validate an uploaded file's type and size. */
  validateFile(file: UploadedFile): void {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIMES.includes(file.mimetype) || !ALLOWED_EXTS.includes(ext)) {
      throw new BadRequestException('Only JPEG, PNG, and WebP images are allowed (max 5MB)');
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Image size must be less than 5MB');
    }
  }

  /**
   * Upload a file to Supabase Storage and return its public URL.
   *
   * Uses the CALLER's user-scoped client so Supabase Storage authorization
   * (object policies + bucket visibility) is enforced server-side. The service
   * role key is NOT used here. The `menu-images` bucket must exist with an
   * INSERT policy for `authenticated` and public SELECT — provisioned via SQL,
   * not at runtime (creating buckets requires the service role / dashboard).
   */
  async uploadImage(file: UploadedFile, token?: string) {
    this.validateFile(file);

    const sb = this.supabase.userClient(token);

    const safeExt = ALLOWED_EXTS.find((e) => e === extname(file.originalname).toLowerCase()) ?? '.png';
    const fileName = `${Date.now()}-${randomUUID().replace(/-/g, '')}${safeExt}`;

    const { error } = await sb.storage.from(BUCKET).upload(fileName, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
      cacheControl: '3600',
    });

    if (error) {
      // Surface a clear hint if the bucket/policy is missing.
      if (/bucket not found|not found/i.test(error.message)) {
        throw new BadRequestException(
          `Storage bucket "${BUCKET}" is missing or not writable. Provision it and add an authenticated INSERT policy.`,
        );
      }
      throw new BadRequestException(`Upload failed: ${error.message}`);
    }

    const { data: { publicUrl } } = sb.storage.from(BUCKET).getPublicUrl(fileName);

    return {
      url: publicUrl,
      path: fileName,
      size: file.size,
      mimetype: file.mimetype,
    };
  }
}
