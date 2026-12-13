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
