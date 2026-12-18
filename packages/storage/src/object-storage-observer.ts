export type ObjectStorageOperation =
  | 'object-storage.delete'
  | 'object-storage.exists'
  | 'object-storage.put-original'
  | 'object-storage.stat'

export type ObjectStorageObserver = {
  run<Value>(
    operation: ObjectStorageOperation,
    task: () => Promise<Value>,
  ): Promise<Value>
}

export const runObjectStorageOperation = <Value>(
  observer: ObjectStorageObserver | undefined,
  operation: ObjectStorageOperation,
  task: () => Promise<Value>,
): Promise<Value> => (observer ? observer.run(operation, task) : task())
