import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

/** Standardized error envelope: { statusCode, message, path, timestamp, requestId }. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();
    const isProduction = process.env.NODE_ENV === 'production';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let requestId = req['requestId'] || 'unknown';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : (body as any)?.message ?? exception.message;
      if (Array.isArray(message)) message = message.join('; ');
    } else {
      this.logger.error(`Unhandled exception on ${req.method} ${req.url}`, (exception as Error)?.stack);
    }

    // Log security-relevant errors
    if (status === HttpStatus.UNAUTHORIZED || status === HttpStatus.FORBIDDEN) {
      this.logger.warn(`Security alert: ${status} on ${req.method} ${req.url} from ${req.ip}`);
    }

    // Sanitize error messages in production
    if (isProduction) {
      message = this.sanitizeErrorMessage(message, status);
    }

    res.status(status).json({
      statusCode: status,
      message,
      path: req.url,
      timestamp: new Date().toISOString(),
      requestId,
    });
  }

  private sanitizeErrorMessage(message: string, status: number): string {
    // Return generic messages for security-sensitive errors in production
    if (status === HttpStatus.UNAUTHORIZED) {
      return 'Authentication required';
    }
    if (status === HttpStatus.FORBIDDEN) {
      return 'Access denied';
    }
    if (status === HttpStatus.NOT_FOUND) {
      return 'Resource not found';
    }
    if (status === HttpStatus.TOO_MANY_REQUESTS) {
      return 'Too many requests';
    }
    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      return 'An error occurred';
    }
    // For other errors, return a generic message
    return message;
  }
}
