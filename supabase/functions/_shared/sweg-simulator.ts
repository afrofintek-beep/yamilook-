// In-memory fixtures only. No HTTP, secrets, fiscal signing or wallet access.
type Channel = 'YAMILOOK' | 'KOSOLOLA';
type Sale = {
  channel: Channel;
  payment: string;
  confirmed: boolean;
  items: { sku: string; quantity: number; cents: number }[];
};
type State = 'Pending' | 'Issued' | 'Rejected';
type Entry = { fingerprint: string; state: State; payload: ReturnType<typeof build> };

function build(series: string, sequence: number, sale: Sale, reference?: string) {
  const documentType = reference ? 'NC' : 'FT';
  const seriesCode = documentType + series;
  return {
    documentDate: '2026-12-16', documentType, seriesCode,
    documentNo: documentType + ' ' + seriesCode + '/' + sequence,
    eacCode: '00000', customerTaxID: '0000000000', customerCountry: 'AO',
    companyName: 'CLIENTE FICTICIO',
    lines: sale.items.map(({ sku, quantity, cents }, i) => ({
      lineNumber: i + 1, productCode: sku, productDescription: 'TESTE ' + sku,
      quantity, unitOfMeasure: 'UN', unitPriceBase: cents / 100, unitPrice: cents / 100,
      taxes: [{ taxCode: 'NOR', taxType: 'IVA', taxCountryRegion: 'AO', taxPercentage: 14 }],
      ...(reference ? { referenceInfo: { reference, reason: 'Devolucao total simulada' } } : {}),
    })),
  };
}

export function createSwegSimulator() {
  const merchants = new Map<string, ReturnType<typeof ledger>>();
  function ledger(series: string) {
    const records = new Map<string, Entry>();
    const sequences = { FT: 0, NC: 0 };
    function read(no: string) {
      const record = records.get(no);
      if (!record) throw Error('unknown_document');
      return record;
    }
    function view(record: Entry) {
      return { simulation: true, status: record.state, successful: record.state === 'Issued',
        payload: structuredClone(record.payload) };
    }
    function submit(sale: Sale, invoiceNo?: string) {
      if (sale.confirmed !== true || !['YAMILOOK','KOSOLOLA'].includes(sale.channel)
          || typeof sale.payment !== 'string' || !/^SIM-[A-Z0-9-]{1,40}$/.test(sale.payment))
        throw Error('invalid_payment');
      if (!Array.isArray(sale.items) || !sale.items.length || sale.items.length > 100)
        throw Error('invalid_lines');
      const items = Array.from(sale.items, item => {
        if (!item || typeof item.sku !== 'string' || !/^[A-Z0-9-]{1,24}$/.test(item.sku)
          || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000
          || !Number.isInteger(item.cents) || item.cents < 1 || item.cents > 1e9)
          throw Error('invalid_line');
        return { sku: item.sku, quantity: item.quantity, cents: item.cents };
      });
      const fingerprint = JSON.stringify([sale.payment, items]);
      const kind = invoiceNo === undefined ? 'FT' : 'NC';
      if (invoiceNo !== undefined) {
        const original = read(invoiceNo);
        if (original.payload.documentType !== 'FT' || original.state !== 'Issued'
          || original.fingerprint !== fingerprint) throw Error('invalid_reference');
      }
      const key = kind + ':' + sale.payment;
      const existing = byPayment.get(key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw Error('payment_conflict');
        return view(existing);
      }
      const payload = build(series, ++sequences[kind], { ...sale, items }, invoiceNo);
      const entry: Entry = { fingerprint, state: 'Pending', payload };
      records.set(payload.documentNo, entry);
      byPayment.set(key, entry);
      return view(entry);
    }
    const byPayment = new Map<string, Entry>();
    return {
      invoice: (sale: Sale) => submit(sale),
      credit(sale: Sale, no: string) {
        if (!no) throw Error('missing_reference');
        return submit(sale, no);
      },
      status: (no: string) => view(read(no)),
      resolve(no: string, state: Exclude<State,'Pending'>) {
        const entry = read(no);
        if (!['Issued','Rejected'].includes(state) || (entry.state !== 'Pending' && state !== entry.state))
          throw Error('invalid_transition');
        entry.state = state;
        return view(entry);
      },
    };
  }
  return (merchant: 'SIM-A' | 'SIM-B') => {
    if (merchant !== 'SIM-A' && merchant !== 'SIM-B') throw Error('unknown_merchant');
    const current = merchants.get(merchant) ?? ledger(merchant.replace('-', ''));
    merchants.set(merchant, current);
    return current;
  };
}

