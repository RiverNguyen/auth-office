import { MailerService } from './mailer.service';

describe('MailerService.sendMail', () => {
  const make = (isResignedEmail: jest.Mock) => {
    const mailer = new MailerService({} as never, { isResignedEmail } as never);
    const detailed = jest
      .spyOn(mailer, 'sendMailDetailed')
      .mockResolvedValue({ ok: true });
    return { mailer, detailed };
  };

  it('không gửi cho người đã nghỉ việc', async () => {
    const { mailer, detailed } = make(jest.fn().mockResolvedValue(true));
    await expect(mailer.sendMail('old@bateco.com.vn', 's', 'h')).resolves.toBe(false);
    expect(detailed).not.toHaveBeenCalled();
  });

  it('vẫn gửi cho người đang làm', async () => {
    const { mailer, detailed } = make(jest.fn().mockResolvedValue(false));
    await expect(mailer.sendMail('a@bateco.com.vn', 's', 'h')).resolves.toBe(true);
    expect(detailed).toHaveBeenCalledTimes(1);
  });

  it('Bravo lỗi thì vẫn gửi như trước', async () => {
    const { mailer, detailed } = make(jest.fn().mockRejectedValue(new Error('down')));
    await expect(mailer.sendMail('a@bateco.com.vn', 's', 'h')).resolves.toBe(true);
    expect(detailed).toHaveBeenCalledTimes(1);
  });
});
