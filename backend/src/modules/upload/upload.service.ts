import { Injectable, BadRequestException } from '@nestjs/common';
import { extname } from 'path';
import { SupabaseService } from '../../database/supabase.service';

const ALLOWED_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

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

  /** Upload a file to Supabase Storage and return its public URL. */
  async uploadImage(file: UploadedFile) {
    this.validateFile(file);

    const sb = this.supabase.adminClient();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}${extname(file.originalname)}`;
    const filePath = `menu-images/${fileName}`;

    const { error } = await sb.storage.from('menu-images').upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

    if (error) {
      throw new BadRequestException(`Upload failed: ${error.message}`);
    }

    const { data: { publicUrl } } = sb.storage.from('menu-images').getPublicUrl(filePath);

    return {
      url: publicUrl,
      path: filePath,
      size: file.size,
      mimetype: file.mimetype,
    };
  }
}
