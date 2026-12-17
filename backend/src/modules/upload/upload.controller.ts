import { Controller, Post, UseInterceptors, UploadedFile, BadRequestException, UseGuards, Req } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags, ApiConsumes } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { extname } from 'path';

interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@ApiTags('upload')
@ApiBearerAuth()
@Controller('upload')
export class UploadController {
  constructor(private readonly supabase: SupabaseService) {}

  @Post('image')
  @Roles('MANAGER')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
      fileFilter: (req, file, callback) => {
        const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
        const ext = extname(file.originalname).toLowerCase();

        if (!allowedMimes.includes(file.mimetype) || !allowedExts.includes(ext)) {
          return callback(new BadRequestException('Only JPEG, PNG, and WebP images are allowed (max 5MB)'), false);
        }
        callback(null, true);
      },
    })
  )
  @ApiConsumes('multipart/form-data')
  async uploadImage(@UploadedFile() file: UploadedFile, @Req() req: AuthenticatedRequest) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    const sb = this.supabase.adminClient();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}${extname(file.originalname)}`;
    const filePath = `menu-images/${fileName}`;

    const { data, error } = await sb.storage.from('menu-images').upload(filePath, file.buffer, {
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
