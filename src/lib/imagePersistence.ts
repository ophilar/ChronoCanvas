export async function persistUploadedImage<T>(
  upload: () => Promise<string>,
  persist: (imageUrl: string) => Promise<T>,
  rollback: () => Promise<void>,
): Promise<T> {
  try {
    return await persist(await upload());
  } catch (error) {
    try {
      await rollback();
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Image save failed and image rollback also failed.');
    }
    throw error;
  }
}

export async function cleanupCommittedImages(
  imageUrls: string[],
  remove: (imageUrl: string) => Promise<void>,
  message: string,
): Promise<AggregateError | null> {
  const results = await Promise.allSettled(imageUrls.map(async (url) => remove(url)));
  const errors = results
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map((result) => result.reason);
  return errors.length > 0 ? new AggregateError(errors, message) : null;
}
