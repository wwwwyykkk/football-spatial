const mockQuery = jest.fn();
const mockConnect = jest.fn();
const mockRelease = jest.fn();
const mockBegin = jest.fn();
const mockCommit = jest.fn();
const mockRollback = jest.fn();

const mockClient = {
  query: mockQuery,
  release: mockRelease,
};

const mockPool = {
  query: mockQuery,
  connect: mockConnect.mockResolvedValue(mockClient),
};

jest.mock('pg', () => ({
  Pool: jest.fn(() => mockPool),
}));

export { mockPool, mockClient, mockQuery, mockConnect, mockRelease, mockBegin, mockCommit, mockRollback };

export function resetAllMocks() {
  jest.clearAllMocks();
  mockConnect.mockResolvedValue(mockClient);
  mockQuery.mockReset();
}
