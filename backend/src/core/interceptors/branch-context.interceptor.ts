import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { contextStorage } from '../../prisma/prisma.service';

/**
 * Sets branchId from JWT user payload into AsyncLocalStorage before each request.
 * This activates PostgreSQL RLS filtering per-branch automatically.
 */
@Injectable()
export class BranchContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (user?.branchId) {
      return new Observable((observer) => {
        contextStorage.run({ branchId: user.branchId }, () => {
          next.handle().subscribe({
            next: (value) => observer.next(value),
            error: (err) => observer.error(err),
            complete: () => observer.complete(),
          });
        });
      });
    }

    return next.handle();
  }
}
