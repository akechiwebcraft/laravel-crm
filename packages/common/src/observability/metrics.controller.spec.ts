import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';

describe('MetricsController', () => {
  it('sets the Prometheus content type and writes the raw exposition text via res.end (bypassing the JSON envelope)', async () => {
    const metrics = new MetricsService('gateway');
    const controller = new MetricsController(metrics);
    const setHeader = jest.fn();
    const end = jest.fn();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await controller.get({ setHeader, end } as any);

    expect(setHeader).toHaveBeenCalledWith('Content-Type', metrics.contentType);
    expect(end).toHaveBeenCalledTimes(1);
    expect(end.mock.calls[0][0]).toContain('service="gateway"');
  });
});
