export type Params = {
  id: "params";
  dolar: number; // ARS por USD
  rollo: number; // ARS por rollo de filamento
  pesoRollo: number; // gramos por rollo
  falla: number; // 0.1 = 10 %
  comision: number; // comisión ML, 0.15
  cuotas: number; // costo por ofrecer cuotas, 0.09
  envio: number; // envío gratis promedio por venta, ARS
  objetivo: number; // ganancia neta mensual buscada, ARS
  kwh?: number; // precio del kWh de luz, ARS
  printerW?: number; // consumo de la impresora imprimiendo, W
};

export type CostItem = { name: string; amount: number };

export type Product = {
  id: string;
  name: string;
  kind: "cuadro" | "3d" | "otro";
  units: number; // unidades por venta (combos)
  frameUsd: number; // costo unitario del cuadro importado (USD); 0 si no aplica
  frameArs: number; // costo fijo del cuadro en ARS (si no es importado)
  grams: number; // gramos de filamento por venta (sin falla)
  items: CostItem[]; // insumos por venta
  fixedCost: number | null; // si está, reemplaza al cálculo
  price: number | null; // precio de venta en ML
  directPrice: number | null; // precio de venta por fuera
  mlItemId: string; // una o varias publicaciones MLA separadas por coma
  offersCuotas: boolean;
  freeShipping: boolean;
  active: boolean;
  note: string;
  /** Horas de impresión 3D por venta (para el costo de luz). */
  printHours?: number;
};

export type Expense = {
  id: string;
  name: string;
  amount: number;
  type: "Negocio" | "Personal";
  note: string;
  /** Solo para gastos de un cierre puntual (p. ej. la factura de ML): fecha de inicio del cierre (el día 8). */
  cierre?: string;
  /** Parte de la factura que es publicidad (Product Ads). */
  ads?: number;
  /** Gasto imprevisto puntual (pieza de la impresora, electricista, service…): fecha en que lo pagaste. */
  date?: string;
  category?: string;
};

export type Channel = "ml" | "fuera";

export type Sale = {
  id: string;
  date: string; // YYYY-MM-DD
  productId: string | null;
  productName: string;
  channel: Channel;
  qty: number;
  total: number; // lo que pagó el comprador (bruto)
  cost: number; // costo de productos
  mlFees: number; // comisión + cuotas + impuestos cobrados por ML
  shipping: number; // envío a cargo del vendedor
  ads: number; // publicidad atribuida
  payment: string; // medio de pago (ventas por fuera)
  mlOrderId: string | null;
  mlItemId?: string; // publicación MLA de la venta
  province?: string; // provincia del comprador
  taxes?: number; // impuestos y percepciones cobrados en esa venta (incluidos en mlFees)
  bonus?: number; // descuentos y bonificaciones a tu favor (ya restados de mlFees)
  status: string;
  source: "manual" | "excel" | "api";
  note: string;
  /** Impresión 3D a pedido: gramos de filamento por pieza. */
  grams?: number;
  /** Impresión 3D a pedido: horas de impresión en total (para la luz). */
  hours?: number;
};

export type ImportLog = {
  id: string;
  filename: string;
  kind: string;
  rows: number;
  added: number;
  skipped: number;
  date: string;
};

export type Collections = {
  params: Params;
  products: Product;
  expenses: Expense;
  sales: Sale;
  imports: ImportLog;
};

export type CollectionName = keyof Collections;
