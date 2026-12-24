import { type DynamicModule, Module } from '@nestjs/common';
import { EXPORT_GATEWAY_OPTIONS, ExportGateway, type ExportGatewayOptions } from './export-gateway';

/**
 * Provides a configured {@link ExportGateway} (doc 17). Business services import
 * `ExportGatewayModule.forRoot({ opsServiceUrl, internalAuthSecret })` — usually
 * resolved from their own config — to wire `GET /<entity>/export`.
 */
@Module({})
export class ExportGatewayModule {
  static forRoot(options: ExportGatewayOptions): DynamicModule {
    return {
      module: ExportGatewayModule,
      global: true,
      providers: [
        { provide: EXPORT_GATEWAY_OPTIONS, useValue: options },
        ExportGateway,
      ],
      exports: [ExportGateway],
    };
  }
}
