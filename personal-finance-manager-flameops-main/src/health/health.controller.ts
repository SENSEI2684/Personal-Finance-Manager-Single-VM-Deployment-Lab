import { Controller, Get, Header } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthResponseDto } from './dto/health-response.dto';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Check application and PostgreSQL health',
    description:
      'Runs a read-only query through the application database connection. Returns 503 if PostgreSQL is unavailable.',
  })
  @ApiOkResponse({
    description: 'The API can query PostgreSQL.',
    type: HealthResponseDto,
    example: { status: 'ok', database: 'up' },
  })
  @ApiServiceUnavailableResponse({
    description: 'The PostgreSQL connection or query failed.',
    type: HealthResponseDto,
    example: { status: 'error', database: 'down' },
  })
  check(): Promise<HealthResponseDto> {
    return this.healthService.check();
  }
}
