const express = require("express");
const multer = require("multer");
const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});
const UserController = require("../controllers/UserController.js");
const SupplierController = require("../controllers/SupplierController.js");
const ClientController = require("../controllers/ClientController.js");
const InvoicesController = require("../controllers/InvoicesController.js");
const DeliveriesController = require("../controllers/DeliveriesController.js");
const UtilsController = require("../controllers/UtilsController.js");
const PaymentsController = require("../controllers/PaymentsController.js");
const CashflowController = require("../controllers/CashflowController");
const ProductController = require("../controllers/ProductController.js");
const DeliveryNoteController = require("../controllers/DeliveryNoteController.js");
const PaycheckController = require("../controllers/PaycheckController.js");
const BooksController = require("../controllers/BooksController.js");
const OrderController = require("../controllers/OrderController.js");
const StockController = require("../controllers/StockController.js");
const RetentionCertificatesController = require("../controllers/RetentionCertificatesController.js");
const AccountMovementController = require("../controllers/AccountMovementController.js");
const FixedExpenseController = require("../controllers/FixedExpenseController.js");
const AporteController = require("../controllers/AporteController.js");
const VepController = require("../controllers/VepController.js");
const CreditCardExpenseController = require("../controllers/CreditCardExpenseController.js");
const SupplierAccountController = require("../controllers/SupplierAccountController.js");
const SupplierInvoiceController = require("../controllers/SupplierInvoiceController.js");
const CronController = require("../controllers/CronController.js");
const BankReconciliationController = require("../controllers/BankReconciliationController.js");
const PaymentOrderController = require("../controllers/PaymentOrderController.js");
const UploadController = require("../controllers/UploadController.js");
const PresenceController = require("../controllers/PresenceController.js");
const AuditLogController = require("../controllers/AuditLogController.js");
const EmployeeController = require("../controllers/EmployeeController.js");
const AttendanceController = require("../controllers/AttendanceController.js");
const FaceController = require("../controllers/FaceController.js");

// USERS
router.get("/users", (req, res, next) =>
  UserController.getUsers(req, res, next)
);

router.post("/users/login", (req, res, next) =>
  UserController.login(req, res, next)
);

router.get("/users/:user_id", (req, res, next) =>
  UserController.getUserById(req, res, next)
);

router.get("/users/medical-history/:user_id", (req, res, next) =>
  UserController.medicalHistory(req, res, next)
);

router.get("/users/username/:username", (req, res, next) =>
  UserController.getUserByUsername(req, res, next)
);

router.get("/users/email/:email", (req, res, next) =>
  UserController.getUserByEmail(req, res, next)
);

router.post("/users", (req, res, next) =>
  UserController.createUser(req, res, next)
);

router.post("/users/register", (req, res, next) =>
  UserController.createUser(req, res, next)
);

router.post("/users/forgot-password", (req, res, next) =>
  UserController.recoverPassword(req, res, next)
);

router.patch("/users/:user_id", (req, res, next) =>
  UserController.getUserByIdAndUpdate(req, res, next)
);

router.delete("/users/:user_id", (req, res, next) =>
  UserController.deleteUserById(req, res, next)
);

// AUDIT LOG (quien cargo, edito o elimino)
router.get("/audit-log", (req, res, next) =>
  AuditLogController.getAuditLog(req, res, next)
);

router.get("/audit-log/filters", (req, res, next) =>
  AuditLogController.getAuditLogFilters(req, res, next)
);

// PRESENCE (usuarios en linea)
router.get("/presence", (req, res, next) =>
  PresenceController.getPresence(req, res, next)
);

router.post("/presence/session", (req, res, next) =>
  PresenceController.startSession(req, res, next)
);

router.post("/presence/heartbeat", (req, res, next) =>
  PresenceController.heartbeat(req, res, next)
);

router.post("/presence/session/end", (req, res, next) =>
  PresenceController.endSession(req, res, next)
);

// PAYMENTS
router.get("/payments", (req, res, next) =>
  PaymentsController.getPayments(req, res, next)
);

router.post("/payments", (req, res, next) =>
  PaymentsController.createPayment(req, res, next)
);

router.patch("/payments/:payment_id", (req, res, next) =>
  PaymentsController.getPaymentByIdAndUpdate(req, res, next)
);

router.delete("/payments/:payment_id", (req, res, next) =>
  PaymentsController.deletePaymentById(req, res, next)
);

// RETENTION CERTIFICATES
router.get("/retention-certificates/payments", (req, res, next) =>
  RetentionCertificatesController.getRetentionPayments(req, res, next)
);

router.get("/retention-certificates/payments/:payment_id", (req, res, next) =>
  RetentionCertificatesController.getRetentionPaymentById(req, res, next)
);

router.post("/retention-certificates/payments", (req, res, next) =>
  RetentionCertificatesController.createRetentionPayment(req, res, next)
);

router.patch("/retention-certificates/payments/:payment_id", (req, res, next) =>
  RetentionCertificatesController.updateRetentionPayment(req, res, next)
);

router.patch("/retention-certificates/payments/:payment_id/retention-date", (req, res, next) =>
  RetentionCertificatesController.updateRetentionDate(req, res, next)
);

router.delete("/retention-certificates/payments/:payment_id", (req, res, next) =>
  RetentionCertificatesController.deleteRetentionPayment(req, res, next)
);

router.get("/retention-certificates/by-invoice", (req, res, next) =>
  RetentionCertificatesController.getRetentionByInvoice(req, res, next)
);

router.get("/retention-certificates/:payment_id", (req, res, next) =>
  RetentionCertificatesController.getRetentionCertificate(req, res, next)
);

router.get("/retention-certificates/certificate/:certificate_number", (req, res, next) =>
  RetentionCertificatesController.getRetentionCertificateByNumber(req, res, next)
);

// SUPPLIERS

router.get("/suppliers", (req, res, next) =>
  SupplierController.getSuppliers(req, res, next)
);

router.get("/suppliers/:supplier_id", (req, res, next) =>
  SupplierController.getSupplierById(req, res, next)
);

router.get("/suppliers/name/:fantasy_name", (req, res, next) =>
  SupplierController.getSupplierBySupplierName(req, res, next)
);

router.get("/suppliers/email/:email", (req, res, next) =>
  SupplierController.getSupplierByEmail(req, res, next)
);

router.get("/suppliers/cuit/status", (req, res, next) =>
  SupplierController.getCuitStatuses(req, res, next)
);

router.get("/suppliers/cuit/:cuit/status", (req, res, next) =>
  SupplierController.getCuitStatus(req, res, next)
);

router.get("/suppliers/:supplier_id/cuit-status", (req, res, next) =>
  SupplierController.getSupplierCuitStatus(req, res, next)
);

router.post("/suppliers", (req, res, next) =>
  SupplierController.createSupplier(req, res, next)
);

router.patch("/suppliers/:supplier_id", (req, res, next) =>
  SupplierController.getSupplierByIdAndUpdate(req, res, next)
);

router.delete("/suppliers/:supplier_id", (req, res, next) =>
  SupplierController.deleteSupplierById(req, res, next)
);

// DELIVERY_NOTE

router.get("/deliverynotes", (req, res, next) =>
  DeliveryNoteController.getDeliveryNotes(req, res, next)
);

router.get("/deliverynotes/:deliverynote_id", (req, res, next) =>
  DeliveryNoteController.getDeliveryNoteById(req, res, next)
);

router.get("/deliverynotes/name/:fantasy_name", (req, res, next) =>
  DeliveryNoteController.getDeliveryNoteByDeliveryNoteName(req, res, next)
);

router.get("/deliverynotes/email/:email", (req, res, next) =>
  DeliveryNoteController.getDeliveryNoteByEmail(req, res, next)
);

router.post("/deliverynotes", (req, res, next) =>
  DeliveryNoteController.createDeliveryNote(req, res, next)
);

router.patch("/deliverynotes/:deliverynote_id", (req, res, next) =>
  DeliveryNoteController.getDeliveryNoteByIdAndUpdate(req, res, next)
);

router.delete("/deliverynotes/:deliverynote_id", (req, res, next) =>
  DeliveryNoteController.deleteDeliveryNoteById(req, res, next)
);

// ORDERS

router.get("/orders", (req, res, next) =>
  OrderController.getOrders(req, res, next)
);

router.get("/orders/active", (req, res, next) =>
  OrderController.getActiveOrders(req, res, next)
);

router.get("/orders/:order_id/export/excel", (req, res, next) =>
  OrderController.exportOrderToExcel(req, res, next)
);

router.get("/orders/:order_id", (req, res, next) =>
  OrderController.getOrderById(req, res, next)
);

router.post("/orders", (req, res, next) =>
  OrderController.createOrder(req, res, next)
);

router.patch("/orders/:order_id", (req, res, next) =>
  OrderController.getOrderByIdAndUpdate(req, res, next)
);

router.delete("/orders/:order_id", (req, res, next) =>
  OrderController.deleteOrderById(req, res, next)
);

// PRODUCTS

router.get("/products", (req, res, next) =>
  ProductController.getProducts(req, res, next)
);

router.get("/products/:product_id", (req, res, next) =>
  ProductController.getProductById(req, res, next)
);

router.get("/products/name/:name", (req, res, next) =>
  ProductController.getProductByProductName(req, res, next)
);

router.post("/products", (req, res, next) =>
  ProductController.createProduct(req, res, next)
);

router.patch("/products/:product_id", (req, res, next) =>
  ProductController.getProductByIdAndUpdate(req, res, next)
);

router.delete("/products/:product_id", (req, res, next) =>
  ProductController.deleteProductById(req, res, next)
);

// CLIENTS

router.get("/clients", (req, res, next) =>
  ClientController.getClients(req, res, next)
);

router.get("/clients/:client_id", (req, res, next) =>
  ClientController.getClientById(req, res, next)
);

router.get("/clients/name/:fantasy_name", (req, res, next) =>
  ClientController.getClientByClientName(req, res, next)
);

router.get("/clients/email/:email", (req, res, next) =>
  ClientController.getClientByEmail(req, res, next)
);

router.post("/clients", (req, res, next) =>
  ClientController.createClient(req, res, next)
);

router.patch("/clients/:client_id", (req, res, next) =>
  ClientController.getClientByIdAndUpdate(req, res, next)
);

router.delete("/clients/:client_id", (req, res, next) =>
  ClientController.deleteClientById(req, res, next)
);

// INVOICES

router.get("/invoices", (req, res, next) =>
  InvoicesController.getInvoices(req, res, next)
);

router.get("/invoices/:invoice_id", (req, res, next) =>
  InvoicesController.getInvoiceById(req, res, next)
);

router.post("/invoices", (req, res, next) =>
  InvoicesController.createInvoice(req, res, next)
);

router.patch("/invoices/:invoice_id", (req, res, next) =>
  InvoicesController.getInvoiceByIdAndUpdate(req, res, next)
);

router.delete("/invoices/:invoice_id", (req, res, next) =>
  InvoicesController.deleteInvoiceById(req, res, next)
);

// DELIVERIES

router.get("/deliveries", (req, res, next) =>
  DeliveriesController.getDeliveries(req, res, next)
);

router.get("/deliveries/:delivery_id", (req, res, next) =>
  DeliveriesController.getDeliveryById(req, res, next)
);

router.post("/deliveries", (req, res, next) =>
  DeliveriesController.createDelivery(req, res, next)
);

router.patch("/deliveries/:delivery_id", (req, res, next) =>
  DeliveriesController.getDeliveryByIdAndUpdate(req, res, next)
);

router.delete("/deliveries/:delivery_id", (req, res, next) =>
  DeliveriesController.deleteDeliveryById(req, res, next)
);

// PAYCHECKS

router.get("/paychecks", (req, res, next) =>
  PaycheckController.getPaychecks(req, res, next)
);

router.get("/paychecks-7days", (req, res, next) =>
  PaycheckController.getPaychecksForNextWeek(req, res, next)
);

router.get("/paychecks/:paycheck_id", (req, res, next) =>
  PaycheckController.getPaycheckById(req, res, next)
);

router.post("/paychecks", (req, res, next) =>
  PaycheckController.createPaycheck(req, res, next)
);

router.patch("/paychecks/:paycheck_id", (req, res, next) =>
  PaycheckController.getPaycheckByIdAndUpdate(req, res, next)
);

router.delete("/paychecks/:paycheck_id", (req, res, next) =>
  PaycheckController.deletePaycheckById(req, res, next)
);

// CASHFLOW

router.get("/cashflow", (req, res, next) =>
  CashflowController.getCashflows(req, res, next)
);

router.get("/cashflow/export/excel", (req, res, next) =>
  CashflowController.exportCashflowToExcel(req, res, next)
);

router.get("/cashflow/:cashflow_id", (req, res, next) =>
  CashflowController.getCashflowById(req, res, next)
);

router.post("/cashflow", (req, res, next) =>
  CashflowController.createCashflow(req, res, next)
);

router.patch("/cashflow/:cashflow_id", (req, res, next) =>
  CashflowController.updateCashflowById(req, res, next)
);

router.delete("/cashflow/:cashflow_id", (req, res, next) =>
  CashflowController.deleteCashflowById(req, res, next)
);

// BOOKS

router.get("/books/compras/comprobantes", (req, res, next) =>
  BooksController.getComprasComprobantes(req, res, next)
);
router.get("/books/ventas/comprobantes", (req, res, next) =>
  BooksController.getVentasComprobantes(req, res, next)
);
router.get("/books/compras/alicuotas", (req, res, next) =>
  BooksController.getComprasAlicuotas(req, res, next)
);
router.get("/books/ventas/alicuotas", (req, res, next) =>
  BooksController.getVentasAlicuotas(req, res, next)
);

// STOCK ENTRIES

router.get("/stock-entries", (req, res, next) =>
  StockController.getStockEntries(req, res, next)
);

router.get("/stock-entries/:stock_entry_id", (req, res, next) =>
  StockController.getStockEntryById(req, res, next)
);

router.post("/stock-entries", (req, res, next) =>
  StockController.createStockEntry(req, res, next)
);

router.patch("/stock-entries/:stock_entry_id", (req, res, next) =>
  StockController.getStockEntryByIdAndUpdate(req, res, next)
);

router.delete("/stock-entries/:stock_entry_id", (req, res, next) =>
  StockController.deleteStockEntryById(req, res, next)
);

// ACCOUNT MOVEMENTS

router.get("/account-movements", (req, res, next) =>
  AccountMovementController.getMovements(req, res, next)
);

router.get("/account-movements/summary", (req, res, next) =>
  AccountMovementController.getSummary(req, res, next)
);

router.get("/account-movements/upcoming-cheques", (req, res, next) =>
  AccountMovementController.getUpcomingCheques(req, res, next)
);

router.get("/account-movements/future-balances", (req, res, next) =>
  AccountMovementController.getFutureBalances(req, res, next)
);

// GASTOS FIJOS
router.get("/fixed-expenses", (req, res, next) =>
  FixedExpenseController.getFixedExpenses(req, res, next)
);

router.get("/fixed-expenses/names", (req, res, next) =>
  FixedExpenseController.getFixedExpenseNames(req, res, next)
);

router.patch("/fixed-expenses/:id", (req, res, next) =>
  FixedExpenseController.updateFixedExpense(req, res, next)
);

router.delete("/fixed-expenses/:id", (req, res, next) =>
  FixedExpenseController.deleteFixedExpense(req, res, next)
);

router.post("/fixed-expenses/:id/amounts", (req, res, next) =>
  FixedExpenseController.createFixedExpenseAmount(req, res, next)
);

router.delete("/fixed-expenses/:id/amounts/:amountId", (req, res, next) =>
  FixedExpenseController.deleteFixedExpenseAmount(req, res, next)
);

router.post("/account-movements", (req, res, next) =>
  AccountMovementController.createMovement(req, res, next)
);

router.patch("/account-movements/:id", (req, res, next) =>
  AccountMovementController.updateMovement(req, res, next)
);

router.delete("/account-movements/:id", (req, res, next) =>
  AccountMovementController.deleteMovement(req, res, next)
);

// SUPPLIER INVOICES (facturas de compra / proveedores)
router.get("/purchase-invoices", (req, res, next) =>
  SupplierInvoiceController.getPurchaseInvoices(req, res, next)
);

router.get("/supplier-invoices", (req, res, next) =>
  SupplierInvoiceController.getSupplierInvoices(req, res, next)
);

router.get("/supplier-invoices/check-duplicate", (req, res, next) =>
  SupplierInvoiceController.checkDuplicateSupplierInvoice(req, res, next)
);

router.get(
  "/supplier-invoices/by-movement/:account_movement_id",
  (req, res, next) =>
    SupplierInvoiceController.getSupplierInvoiceByAccountMovement(
      req,
      res,
      next
    )
);

router.post("/supplier-invoices", (req, res, next) =>
  SupplierInvoiceController.createSupplierInvoice(req, res, next)
);

router.patch("/supplier-invoices/:id/image", (req, res, next) =>
  SupplierInvoiceController.setSupplierInvoiceImage(req, res, next)
);

router.patch("/supplier-invoices/:id/dates", (req, res, next) =>
  SupplierInvoiceController.patchSupplierInvoiceDates(req, res, next)
);

router.patch("/supplier-invoices/:id", (req, res, next) =>
  SupplierInvoiceController.updateSupplierInvoice(req, res, next)
);

// CONCILIACION BANCARIA
router.get("/reconciliation", (req, res, next) =>
  BankReconciliationController.getReconciliation(req, res, next)
);

router.post("/reconciliation/actions", (req, res, next) =>
  BankReconciliationController.runAction(req, res, next)
);

router.delete("/reconciliation/decisions/:id", (req, res, next) =>
  BankReconciliationController.undoDecision(req, res, next)
);

// PAYMENT ORDERS (órdenes de pago)
router.get("/payment-orders/next-number", (req, res, next) =>
  PaymentOrderController.getNextOrderNumber(req, res, next)
);

router.get("/payment-orders/pending", (req, res, next) =>
  PaymentOrderController.getPendingItems(req, res, next)
);

router.get("/payment-orders", (req, res, next) =>
  PaymentOrderController.getPaymentOrders(req, res, next)
);

router.post("/payment-orders", (req, res, next) =>
  PaymentOrderController.createPaymentOrder(req, res, next)
);

router.delete("/payment-orders/:id", (req, res, next) =>
  PaymentOrderController.cancelPaymentOrder(req, res, next)
);

router.patch("/payment-orders/:id", (req, res, next) =>
  PaymentOrderController.updatePaymentOrder(req, res, next)
);

// UPLOADS (Cloudflare R2)
router.post("/uploads/invoice-image", upload.single("file"), (req, res, next) =>
  UploadController.uploadInvoiceImage(req, res, next)
);

router.post("/uploads/delivery-document", upload.single("file"), (req, res, next) =>
  UploadController.uploadDeliveryDocument(req, res, next)
);

router.post("/uploads/credit-card-document", upload.single("file"), (req, res, next) =>
  UploadController.uploadCreditCardDocument(req, res, next)
);

router.get("/uploads/invoice-image-url", (req, res, next) =>
  UploadController.getInvoiceImageUrl(req, res, next)
);

// SUPPLIER ACCOUNTS (cuentas corrientes)
router.get("/supplier-accounts", (req, res, next) =>
  SupplierAccountController.getAllSupplierAccounts(req, res, next)
);

router.get("/supplier-accounts/:supplier_id", (req, res, next) =>
  SupplierAccountController.getSupplierAccount(req, res, next)
);

// APORTES
router.get("/aportes", (req, res, next) => AporteController.getAportes(req, res, next));
router.post("/aportes", (req, res, next) => AporteController.createAporte(req, res, next));
router.patch("/aportes/:id", (req, res, next) => AporteController.updateAporte(req, res, next));
router.delete("/aportes/:id", (req, res, next) => AporteController.deleteAporte(req, res, next));

router.get("/veps/upcoming", (req, res, next) =>
  VepController.getUpcomingVeps(req, res, next)
);
router.get("/veps", (req, res, next) => VepController.getVeps(req, res, next));
router.post("/veps", (req, res, next) => VepController.createVep(req, res, next));
router.patch("/veps/:id", (req, res, next) => VepController.updateVep(req, res, next));
router.patch("/veps/:id/mark-paid", (req, res, next) =>
  VepController.markVepAsPaid(req, res, next)
);
router.delete("/veps/:id", (req, res, next) => VepController.deleteVep(req, res, next));

// TARJETA DE CRÉDITO (gastos aparte de Control)
router.get("/credit-card-expenses", (req, res, next) =>
  CreditCardExpenseController.getCreditCardExpenses(req, res, next)
);
router.post("/credit-card-expenses", (req, res, next) =>
  CreditCardExpenseController.createCreditCardExpense(req, res, next)
);
router.patch("/credit-card-expenses/:id/image", (req, res, next) =>
  CreditCardExpenseController.setCreditCardExpenseImage(req, res, next)
);
router.patch("/credit-card-expenses/:id", (req, res, next) =>
  CreditCardExpenseController.updateCreditCardExpense(req, res, next)
);
router.delete("/credit-card-expenses/:id", (req, res, next) =>
  CreditCardExpenseController.deleteCreditCardExpense(req, res, next)
);

// EMPLEADOS (legajos, solo ADMIN)
const employeesRouter = express.Router();
employeesRouter.use(EmployeeController.requireAdmin);
employeesRouter.post("/upload", upload.single("file"), EmployeeController.uploadEmployeeFile);
employeesRouter.get("/file-url", EmployeeController.getEmployeeFileUrl);
employeesRouter.post("/upload/discard", EmployeeController.discardEmployeeUpload);
// Antes de "/:id" para que "attendance" no se tome como un id.
employeesRouter.get("/attendance/report", AttendanceController.getAttendanceReport);
employeesRouter.get("/", EmployeeController.getEmployees);
employeesRouter.post("/", EmployeeController.createEmployee);
employeesRouter.get("/:id", EmployeeController.getEmployee);
employeesRouter.patch("/:id", EmployeeController.updateEmployee);
employeesRouter.delete("/:id", EmployeeController.deleteEmployee);
employeesRouter.get("/:id/files", EmployeeController.getEmployeeFiles);
employeesRouter.post("/:id/files", EmployeeController.createEmployeeFile);
employeesRouter.delete("/:id/files/:fileId", EmployeeController.deleteEmployeeFile);
employeesRouter.get("/:id/notes", EmployeeController.getEmployeeNotes);
employeesRouter.post("/:id/notes", EmployeeController.createEmployeeNote);
employeesRouter.delete("/:id/notes/:noteId", EmployeeController.deleteEmployeeNote);
employeesRouter.get("/:id/leaves", EmployeeController.getEmployeeLeaves);
employeesRouter.post("/:id/leaves", EmployeeController.createEmployeeLeave);
employeesRouter.delete("/:id/leaves/:leaveId", EmployeeController.deleteEmployeeLeave);
employeesRouter.get("/:id/attendance", AttendanceController.getEmployeeAttendance);
employeesRouter.post("/:id/attendance", AttendanceController.createEmployeeAttendance);
employeesRouter.delete("/:id/attendance/:punchId", AttendanceController.deleteEmployeeAttendance);
employeesRouter.get("/:id/face", FaceController.getEmployeeFace);
employeesRouter.delete("/:id/face", FaceController.deleteEmployeeFace);
employeesRouter.post("/:id/schedules", AttendanceController.createEmployeeSchedule);
employeesRouter.delete("/:id/schedules/:scheduleId", AttendanceController.deleteEmployeeSchedule);
router.use("/employees", employeesRouter);

// FICHAJE (pantalla /fichar, sin login: se valida la clave del dispositivo)
const attendanceKioskRouter = express.Router();
attendanceKioskRouter.use(AttendanceController.requireKiosk);
attendanceKioskRouter.get("/check", AttendanceController.checkKiosk);
attendanceKioskRouter.post("/pin-unlock", AttendanceController.unlockPin);
attendanceKioskRouter.post("/punch", AttendanceController.punch);
// Reconocimiento facial
attendanceKioskRouter.post("/face/enroll", upload.single("photo"), FaceController.enroll);
attendanceKioskRouter.post("/face/punch", FaceController.punch);
router.use("/attendance/kiosk", attendanceKioskRouter);

// CRON (Heroku Scheduler o llamada manual con CRON_SECRET)
router.post("/cron/pending-movements-report", (req, res, next) =>
  CronController.sendPendingMovementsReport(req, res, next)
);

// UTILS
router.post("/utils/send-whatsapp", (req, res, next) =>
  UtilsController.sendWhatsApp(req, res, next)
);

router.post("/utils/email", (req, res, next) =>
  UtilsController.createConfirmAccountTemplate(req, res, next)
);

module.exports = router;
