/**
 * Sau khi sửa luồng, bước cũ có thể bị gán stepOrder âm (giữ FK doc_approval).
 * Chỉ các bước stepOrder > 0 mới là cấu hình hiện tại — dùng khi tìm bước Ban hành + đọc email.
 */
export type PublishStepLike = {
  stepOrder: number;
  actionType: string;
  conditions: unknown;
};

export function getActivePublishStep(
  steps: PublishStepLike[],
): PublishStepLike | undefined {
  const active = steps.filter((s) => s.stepOrder > 0);
  return active.find((s) => s.actionType === 'publish');
}
