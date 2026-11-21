import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

/**
 * Uniform error envelope. Unexpected errors are logged with detail but returned
 * to the client as a generic 500 - no stack traces, SQL or internal ids leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let code = 'internal_error';
    /** Machine-readable reason clients can branch on (e.g. 'email_not_verified'). */
    let reason: string | undefined;
    let extra: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      code = HttpStatus[status]?.toLowerCase() ?? 'error';
      if (typeof body === 'object' && body) {
        const b = body as { code?: unknown; details?: unknown };
        if (typeof b.code === 'string') reason = b.code;
        if (b.details && typeof b.details === 'object') extra = b.details as Record<string, unknown>;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          status = HttpStatus.CONFLICT;
          message = 'A record with the same unique value already exists';
          code = 'conflict';
          break;
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          message = 'Record not found';
          code = 'not_found';
          break;
        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          message = 'Referenced record does not exist';
          code = 'invalid_reference';
          break;
        default:
          this.logger.error({ err: exception, code: exception.code }, 'Unhandled Prisma error');
      }
    } else {
      this.logger.error({ err: exception, path: req.path }, 'Unhandled exception');
    }

    res.status(status).json({ statusCode: status, error: code, message, ...(reason ? { code: reason } : {}), ...(extra ? { details: extra } : {}) });
  }
}
