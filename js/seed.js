// ===== Realistic initial data for instant out-of-the-box experience =====
export const FABRIC_TYPES = [
  { id: 'fabric-nhung', name: 'VẢI NHUNG', kind: 'nhung', code: 'VT-NHUNG', importPrice: 48000, sellPrice: 62000 },
  { id: 'fabric-trai', name: 'VẢI TỒN TRAI', kind: 'trai', code: 'VT-TRAI', importPrice: 42000, sellPrice: 55000 },
  { id: 'fabric-gai', name: 'VẢI TỒN GÁI', kind: 'gai', code: 'VT-GAI', importPrice: 43000, sellPrice: 56000 }
];

export const WAGE_GROUPS = [
  { id: 'cut', name: 'CẮT ỦI', icon: '✂️' },
  { id: 'xe', name: 'TIỀN XE', icon: '🚚' },
  { id: 'may', name: 'THỢ MAY', icon: '🧵' }
];

export const TG_EXCLUDE = [
  'LỬNG LỚN', 'ĐÙI BẢN LỚN', 'ĐÙI DÂY LỚN', 'THÚ DCT', 'THÚ DTD',
  'NHUNG LCT', 'NHUNG LTN', 'NHUNG DCT', 'NHUNG DTN',
  'VẢI TỒN', 'VẢI TỒN TRAI', 'VẢI TỒN GÁI',
  'GÁI TD BABYDOLL', 'GÁI ĐÙI TN BABYDOLL', 'TD Thú Babydoll',
  'TD Thú 5 NÚT', 'TD Thú 5 NÚT LÁ SEN', 'THÚ DÀI TAY LỠ'
];

export function createSeedData() {
  const now = Date.now();
  const day = 86400000;
  const dAgo = (n, hr = 10) => {
    const d = new Date(now - n * day);
    d.setHours(hr, 15, 0, 0);
    return d.getTime();
  };

  const categories = ['TRAI TN', 'GÁI TD', 'NHUNG', 'LỬNG LỚN', 'BABYDOLL', 'VẢI TỒN'];
  const customerGroups = ['Sỉ', 'TỈNH', 'TG', 'Khách lẻ'];

  const products = [
    { id: 'p1', code: 'TTN01', name: 'Bộ Trai TN 0-7', category: 'TRAI TN', importPrice: 32000, sellPrice: 45000, stock: 185, minStock: 30 },
    { id: 'p2', code: 'TTN02', name: 'Bộ Trai TN 8-18', category: 'TRAI TN', importPrice: 38000, sellPrice: 52000, stock: 120, minStock: 25 },
    { id: 'p3', code: 'TTN03', name: 'Đùi Trai TN 0-7', category: 'TRAI TN', importPrice: 28000, sellPrice: 40000, stock: 18, minStock: 25 },
    { id: 'p4', code: 'GTD01', name: 'Gái TD Babydoll', category: 'BABYDOLL', importPrice: 39000, sellPrice: 56000, stock: 94, minStock: 20 },
    { id: 'p5', code: 'GTD02', name: 'Gái Đùi TN Babydoll', category: 'BABYDOLL', importPrice: 35000, sellPrice: 50000, stock: 12, minStock: 20 },
    { id: 'p6', code: 'GTD03', name: 'TD Thú 5 Nút Lá Sen', category: 'GÁI TD', importPrice: 42000, sellPrice: 59000, stock: 68, minStock: 15 },
    { id: 'p7', code: 'NH01', name: 'Nhung LCT Dài', category: 'NHUNG', importPrice: 52000, sellPrice: 72000, stock: 54, minStock: 15 },
    { id: 'p8', code: 'NH02', name: 'Nhung DCT Đùi', category: 'NHUNG', importPrice: 47000, sellPrice: 65000, stock: 0, minStock: 15 },
    { id: 'p9', code: 'LL01', name: 'Lửng Lớn Cotton', category: 'LỬNG LỚN', importPrice: 45000, sellPrice: 64000, stock: 140, minStock: 20 },
    { id: 'p10', code: 'LL02', name: 'Đùi Bản Lớn', category: 'LỬNG LỚN', importPrice: 36000, sellPrice: 52000, stock: 88, minStock: 20 },
    { id: 'fabric-nhung', code: 'VT-NHUNG', name: 'VẢI NHUNG', category: 'VẢI TỒN', importPrice: 48000, sellPrice: 62000, stock: 42.5, minStock: 10, fabricStock: true, fabricTypeId: 'nhung', fabricTypeName: 'VẢI NHUNG' },
    { id: 'fabric-trai', code: 'VT-TRAI', name: 'VẢI TỒN TRAI', category: 'VẢI TỒN', importPrice: 42000, sellPrice: 55000, stock: 78, minStock: 15, fabricStock: true, fabricTypeId: 'trai', fabricTypeName: 'VẢI TỒN TRAI' },
    { id: 'fabric-gai', code: 'VT-GAI', name: 'VẢI TỒN GÁI', category: 'VẢI TỒN', importPrice: 43000, sellPrice: 56000, stock: 64, minStock: 15, fabricStock: true, fabricTypeId: 'gai', fabricTypeName: 'VẢI TỒN GÁI' }
  ];

  const customers = [
    {
      id: 'c1', code: 'KH001', name: 'Diễm Ngọc', group: 'Sỉ', phone: '0908123456', address: 'Chợ An Đông, Q5', note: 'Khách sỉ lâu năm, lấy đều mỗi tuần',
      debt: 14250000, createdAt: dAgo(120),
      debtLog: [
        { id: 'dl1', t: dAgo(1), type: 'sale', amt: 6850000, bal: 14250000, note: 'HD-DEMO-001' },
        { id: 'dl2', t: dAgo(5), type: 'pay', amt: -5000000, bal: 7400000, note: 'Chuyển khoản Vietcombank' }
      ]
    },
    {
      id: 'c2', code: 'KH002', name: 'Chú Lợi', group: 'Sỉ', phone: '0913456789', address: 'Tân Bình, TP.HCM', note: '',
      debt: 9400000, createdAt: dAgo(95),
      debtLog: [
        { id: 'dl3', t: dAgo(2), type: 'sale', amt: 9400000, bal: 9400000, note: 'HD-DEMO-002' }
      ]
    },
    {
      id: 'c3', code: 'KH003', name: 'Hằng', group: 'TG', phone: '0938777111', address: 'Tiền Giang', note: 'Áp dụng giá TG và thuế 4,4%',
      debt: 3820000, createdAt: dAgo(80),
      debtLog: [{ id: 'dl4', t: dAgo(4), type: 'sale', amt: 3820000, bal: 3820000, note: 'HD-DEMO-003' }]
    },
    {
      id: 'c4', code: 'KH004', name: 'Cô Thảo', group: 'TỈNH', phone: '0977222333', address: 'Cần Thơ', note: 'Gửi chành xe Tô Châu',
      debt: 0, createdAt: dAgo(70),
      debtLog: []
    },
    {
      id: 'c5', code: 'KH005', name: 'Mẹ Oanh', group: 'Sỉ', phone: '0903888999', address: 'Bình Tân', note: '',
      debt: 4920000, createdAt: dAgo(48),
      debtLog: [{ id: 'dl5', t: dAgo(0, 9), type: 'sale', amt: 4920000, bal: 4920000, note: 'HD-DEMO-005' }]
    }
  ];

  const history = [
    {
      id: 'HD-DEMO-005',
      timestamp: dAgo(0, 9),
      date: new Date(dAgo(0, 9)).toLocaleString('vi-VN'),
      type: 'EXPORT',
      partner: 'Mẹ Oanh',
      customerId: 'c5',
      items: [
        { id: 'p1', code: 'TTN01', name: 'Bộ Trai TN 0-7', qty: 60, price: 45000, cost: 32000 },
        { id: 'p4', code: 'GTD01', name: 'Gái TD Babydoll', qty: 40, price: 55500, cost: 39000 }
      ],
      totalQty: 100,
      total: 4920000,
      debtAdded: true,
      paid: false,
      paymentMethod: 'debt'
    },
    {
      id: 'HD-DEMO-001',
      timestamp: dAgo(1, 14),
      date: new Date(dAgo(1, 14)).toLocaleString('vi-VN'),
      type: 'EXPORT',
      partner: 'Diễm Ngọc',
      customerId: 'c1',
      items: [
        { id: 'p2', code: 'TTN02', name: 'Bộ Trai TN 8-18', qty: 75, price: 52000, cost: 38000 },
        { id: 'p6', code: 'GTD03', name: 'TD Thú 5 Nút Lá Sen', qty: 50, price: 59000, cost: 42000 }
      ],
      totalQty: 125,
      total: 6850000,
      debtAdded: true,
      paid: false,
      paymentMethod: 'debt'
    },
    {
      id: 'HD-DEMO-002',
      timestamp: dAgo(2, 11),
      date: new Date(dAgo(2, 11)).toLocaleString('vi-VN'),
      type: 'EXPORT',
      partner: 'Chú Lợi',
      customerId: 'c2',
      items: [
        { id: 'p9', code: 'LL01', name: 'Lửng Lớn Cotton', qty: 100, price: 64000, cost: 45000 },
        { id: 'p10', code: 'LL02', name: 'Đùi Bản Lớn', qty: 60, price: 50000, cost: 36000 }
      ],
      totalQty: 160,
      total: 9400000,
      debtAdded: true,
      paid: false,
      paymentMethod: 'debt'
    },
    {
      id: 'HD-DEMO-003',
      timestamp: dAgo(4, 16),
      date: new Date(dAgo(4, 16)).toLocaleString('vi-VN'),
      type: 'EXPORT',
      partner: 'Hằng',
      customerId: 'c3',
      items: [
        { id: 'p1', code: 'TTN01', name: 'Bộ Trai TN 0-7', qty: 50, price: 44000, cost: 32000 },
        { id: 'p3', code: 'TTN03', name: 'Đùi Trai TN 0-7', qty: 40, price: 39000, cost: 28000 }
      ],
      subtotal: 3760000,
      taxRate: 4.4,
      tax: 165440,
      totalQty: 90,
      total: 3925440,
      debtAdded: true,
      paid: true,
      paidAt: dAgo(3),
      paidAmt: 3925440,
      paymentMethod: 'transfer'
    },
    {
      id: 'HD-DEMO-004',
      timestamp: dAgo(12, 10),
      date: new Date(dAgo(12, 10)).toLocaleString('vi-VN'),
      type: 'EXPORT',
      partner: 'Cô Thảo',
      customerId: 'c4',
      items: [
        { id: 'p7', code: 'NH01', name: 'Nhung LCT Dài', qty: 45, price: 72000, cost: 52000 },
        { id: 'p5', code: 'GTD02', name: 'Gái Đùi TN Babydoll', qty: 35, price: 50000, cost: 35000 }
      ],
      totalQty: 80,
      total: 4990000,
      debtAdded: false,
      paid: true,
      paidAt: dAgo(12, 10),
      paymentMethod: 'cash'
    },
    {
      id: 'NK-DEMO-001',
      timestamp: dAgo(3, 8),
      date: new Date(dAgo(3, 8)).toLocaleString('vi-VN'),
      type: 'IMPORT',
      partner: 'Xưởng Gia Công Bình Tân',
      note: 'Nhập lô đầu tuần',
      fabric: { id: 'fabric-trai', name: 'VẢI TỒN TRAI', qty: 12 },
      items: [
        { id: 'p1', code: 'TTN01', name: 'Bộ Trai TN 0-7', qty: 120, importPrice: 32000, prevImportPrice: 32000 },
        { id: 'p2', code: 'TTN02', name: 'Bộ Trai TN 8-18', qty: 80, importPrice: 38000, prevImportPrice: 38000 }
      ],
      total: 6880000
    }
  ];

  const workers = [
    {
      id: 'w1', name: 'Tâm Nhã', group: 'cut', createdAt: dAgo(60),
      payments: [
        { id: 'wp1', amount: 1450000, createdAt: dAgo(1, 17), note: 'Tính công · Tiền Cắt', source: 'wage-calculator', calculation: { categoryId: 'cat', categoryName: 'Tiền Cắt', lines: [{ name: 'Số Size đồ bé', quantity: 29, layers: 100, unitPrice: 500, amount: 1450000 }] } }
      ]
    },
    { id: 'w2', name: 'Chị Tuyến', group: 'cut', createdAt: dAgo(60), payments: [{ id: 'wp2', amount: 850000, createdAt: dAgo(4), note: 'Cắt lô Babydoll' }] },
    { id: 'w3', name: 'Chú Hải', group: 'xe', createdAt: dAgo(60), payments: [{ id: 'wp3', amount: 650000, createdAt: dAgo(2), note: 'Giao hàng chành xe Q5' }] },
    { id: 'w4', name: 'Chị Gấm', group: 'may', createdAt: dAgo(60), payments: [{ id: 'wp4', amount: 2420000, createdAt: dAgo(0, 11), note: 'May lô Trai TN 0-7' }] },
    { id: 'w5', name: 'Chị Hạnh Trinh', group: 'may', createdAt: dAgo(60), payments: [] },
    { id: 'w6', name: 'Anh Minh', group: 'may', createdAt: dAgo(60), payments: [{ id: 'wp5', amount: 960000, createdAt: dAgo(3), note: 'Tính công · Tiền Khuy A Minh' }] }
  ];

  const employees = [
    { id: 'e1', name: 'Chị Gấm', createdAt: dAgo(40), payments: [{ id: 'ep1', amount: 2420000, createdAt: dAgo(0, 11), note: 'CK tuần này' }] },
    { id: 'e2', name: 'Tâm Nhã', createdAt: dAgo(40), payments: [{ id: 'ep2', amount: 1450000, createdAt: dAgo(1), note: 'CK cắt' }] },
    { id: 'e3', name: 'Chú Hải', createdAt: dAgo(40), payments: [] }
  ];

  const payHistory = [
    { id: 'ph1', type: 'add', coll: 'workers', empName: 'Chị Gấm', amount: 2420000, pid: 'wp4', time: dAgo(0, 11) },
    { id: 'ph2', type: 'add', coll: 'employees', empName: 'Chị Gấm', amount: 2420000, pid: 'ep1', time: dAgo(0, 11) },
    { id: 'ph3', type: 'paid', coll: 'employees', empName: 'Chị Tuyến', amount: 1200000, pid: 'ep_old', time: dAgo(5) }
  ];

  const expenses = [
    { id: 'ex1', title: 'Tiền điện xưởng & kho', category: 'Vận hành', amount: 1850000, date: dAgo(5), note: 'Tháng này' },
    { id: 'ex2', title: 'Bao bì, băng keo đóng hàng', category: 'Vật tư', amount: 420000, date: dAgo(2), note: '50 cuộn băng keo' }
  ];

  return {
    version: 2,
    categories,
    customerGroups,
    products,
    customers,
    history,
    workers,
    workerGroups: [...WAGE_GROUPS],
    employees,
    payHistory,
    expenses,
    taxConfig: { configured: true, rate: 4.4, ids: ['c1', 'c3'] },
    wageRates: {},
    settings: {
      storeName: 'Kho & Bán Hàng Pro',
      storePhone: '0908 123 456',
      storeAddress: 'Cửa hàng chính · TP.HCM',
      invoiceFooter: 'Cảm ơn quý khách đã tin tưởng và ủng hộ!',
      bankId: 'VCB',
      accountNo: '',
      accountName: '',
      debtWarningLimit: 15000000,
      backupReminderDays: 7
    }
  };
}
