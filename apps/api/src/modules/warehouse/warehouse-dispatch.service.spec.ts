import { WarehouseDispatchService } from './warehouse-dispatch.service';

function build(stock: Record<string, { name: string; unit: string; quantity: number }>, packageFails = false) {
  const state = JSON.parse(JSON.stringify(stock)) as typeof stock;
  const created: any[] = [];
  const tx = {
    stockItem: {
      findFirst: jest.fn(async ({ where }: any) => (state[where.id] ? { id: where.id, ...state[where.id] } : null)),
      update: jest.fn(async ({ where, data }: any) => {
        const delta = data.quantity.decrement != null ? -data.quantity.decrement : data.quantity.increment;
        state[where.id]!.quantity += delta;
        return { id: where.id, ...state[where.id] };
      }),
    },
    stockMovement: {
      create: jest.fn(async ({ data }: any) => { created.push(data); }),
      findMany: jest.fn(async () => created.map((c) => ({ itemId: c.itemId, quantity: c.quantity }))),
      deleteMany: jest.fn(async () => { created.length = 0; }),
    },
  };
  const prisma: any = {
    customer: { findUnique: jest.fn().mockResolvedValue({ id: 'c1' }) },
    systemSettings: { findUnique: jest.fn().mockResolvedValue({ address: '1 Warehouse Rd' }) },
    recipient: { create: jest.fn().mockResolvedValue({ id: 'r1' }) },
    stockMovement: { updateMany: jest.fn() },
    $transaction: jest.fn((cb: any) => cb(tx)),
  };
  const packages: any = { create: jest.fn(async () => { if (packageFails) throw new Error('boom'); return { id: 'p1', trackingNumber: 'CRD-1' }; }) };
  return { service: new WarehouseDispatchService(prisma, packages), state, created, packages, prisma };
}

const stock = { soap: { name: 'Soap', unit: 'pcs', quantity: 100 }, perfume: { name: 'Perfume', unit: 'pcs', quantity: 100 } };
const base = { recipient: { name: 'Ada', phone: '080', address: '5 Test St', city: 'Yaba' }, lines: [{ itemId: 'soap', quantity: 2 }, { itemId: 'perfume', quantity: 3 }] };

describe('WarehouseDispatchService', () => {
  it('takes the goods off the shelf and records who got them', async () => {
    const { service, state, created } = build(stock);
    const result = await service.dispatch('c1', base, 'u1');
    expect(state.soap!.quantity).toBe(98);
    expect(state.perfume!.quantity).toBe(97);
    expect(created.map((m) => m.recipientName)).toEqual(['Ada', 'Ada']);
    expect(result).toMatchObject({ summary: '2 x Soap, 3 x Perfume', package: null });
  });

  it('refuses to send more than is in stock', async () => {
    const { service } = build(stock);
    await expect(service.dispatch('c1', { ...base, lines: [{ itemId: 'soap', quantity: 101 }] }, 'u1')).rejects.toThrow(/Only 100/);
  });

  it('books a delivery when asked', async () => {
    const { service, packages } = build(stock);
    const result = await service.dispatch('c1', { ...base, createDelivery: true }, 'u1');
    expect(packages.create).toHaveBeenCalledWith(expect.objectContaining({ description: '2 x Soap, 3 x Perfume', senderId: 'c1' }), 'u1');
    expect(result.package).toEqual({ id: 'p1', trackingNumber: 'CRD-1' });
  });

  it('puts the stock back if the delivery cannot be booked', async () => {
    const { service, state, created } = build(stock, true);
    await expect(service.dispatch('c1', { ...base, createDelivery: true }, 'u1')).rejects.toThrow('boom');
    expect(state.soap!.quantity).toBe(100);
    expect(state.perfume!.quantity).toBe(100);
    expect(created).toHaveLength(0);
  });

  it('needs address details for a delivery but not for a plain dispatch', async () => {
    const { service } = build(stock);
    await expect(service.dispatch('c1', { ...base, recipient: { name: 'Ada' }, createDelivery: true }, 'u1')).rejects.toThrow(/phone, address and city/);
    await expect(service.dispatch('c1', { ...base, recipient: { name: 'Ada' } }, 'u1')).resolves.toBeTruthy();
  });
});
