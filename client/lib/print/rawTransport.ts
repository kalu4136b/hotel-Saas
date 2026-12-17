/**
 * Direct Raw ESC/POS Transport via WebSerial and WebUSB (Chrome / Edge over HTTPS).
 * Gives cashiers instant, zero-dialog thermal printing, native fonts, auto-cut,
 * and RJ-11 cash drawer kick with zero third-party agent install.
 */

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate: UsbAlternateLike;
  alternates: UsbAlternateLike[];
}

interface UsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  vendorId: number;
  productId: number;
  opened: boolean;
  configuration: {
    configurationValue: number;
    interfaces: UsbInterfaceLike[];
  } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
}

let activeSerialPort: SerialPortLike | null = null;
let activeSerialBaudRate = 9600;

let activeUsbDevice: UsbDeviceLike | null = null;
let activeUsbInterfaceNumber: number | null = null;
let activeUsbOutEndpoint: number | null = null;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

export function getRawPrinterStatus() {
  return {
    serialSupported: isWebSerialSupported(),
    usbSupported: isWebUsbSupported(),
    serialConnected: Boolean(activeSerialPort && activeSerialPort.writable),
    serialLabel: activeSerialPort
      ? `Serial Printer (${activeSerialBaudRate} baud)`
      : null,
    usbConnected: Boolean(activeUsbDevice && activeUsbDevice.opened && activeUsbOutEndpoint !== null),
    usbLabel: activeUsbDevice
      ? [activeUsbDevice.manufacturerName, activeUsbDevice.productName]
          .filter(Boolean)
          .join(' ') || `USB Printer (${activeUsbDevice.vendorId.toString(16)}:${activeUsbDevice.productId.toString(16)})`
      : null,
  };
}

export async function connectSerialPrinter(baudRate = 9600): Promise<string> {
  if (!isWebSerialSupported()) {
    throw new Error('WebSerial is not supported in this browser. Use Google Chrome or Microsoft Edge over HTTPS.');
  }

  const serial = (navigator as any).serial;
  const port: SerialPortLike = await serial.requestPort();

  if (activeSerialPort && activeSerialPort !== port) {
    try {
      await activeSerialPort.close();
    } catch {
      // Ignore close error
    }
  }

  if (!port.writable) {
    await port.open({ baudRate });
  }
  activeSerialPort = port;
  activeSerialBaudRate = baudRate;

  const info = port.getInfo?.();
  if (info?.usbVendorId) {
    return `Serial Printer (VID:${info.usbVendorId.toString(16).toUpperCase()} @ ${baudRate})`;
  }
  return `Serial Printer (${baudRate} baud)`;
}

export async function disconnectSerialPrinter(): Promise<void> {
  if (activeSerialPort) {
    try {
      await activeSerialPort.close();
    } catch {
      // Ignore
    }
    activeSerialPort = null;
  }
}

async function ensureSerialPortOpen(baudRate = 9600): Promise<SerialPortLike> {
  if (activeSerialPort && activeSerialPort.writable) {
    return activeSerialPort;
  }

  if (!isWebSerialSupported()) {
    throw new Error('WebSerial not supported');
  }

  // Try auto-reconnecting to a previously authorized serial port
  const serial = (navigator as any).serial;
  const ports: SerialPortLike[] = await serial.getPorts();
  if (ports.length > 0) {
    const port = ports[0];
    if (!port.writable) {
      await port.open({ baudRate });
    }
    activeSerialPort = port;
    activeSerialBaudRate = baudRate;
    return port;
  }

  throw new Error('No Serial thermal printer connected. Connect it in Settings > Printers.');
}

function findUsbPrinterEndpoint(device: UsbDeviceLike): { interfaceNumber: number; endpointNumber: number } | null {
  const interfaces = device.configuration?.interfaces || [];
  // Prefer USB Printer Class (0x07), then fallback to any bulk OUT endpoint
  const sorted = [...interfaces].sort((a, b) => {
    const aIsPrinter = a.alternate?.interfaceClass === 7 ? 0 : 1;
    const bIsPrinter = b.alternate?.interfaceClass === 7 ? 0 : 1;
    return aIsPrinter - bIsPrinter;
  });

  for (const iface of sorted) {
    const endpoints = iface.alternate?.endpoints || [];
    const outEp = endpoints.find((ep) => ep.direction === 'out' && ep.type === 'bulk')
      || endpoints.find((ep) => ep.direction === 'out');
    if (outEp) {
      return { interfaceNumber: iface.interfaceNumber, endpointNumber: outEp.endpointNumber };
    }
  }
  return null;
}

async function openAndClaimUsbDevice(device: UsbDeviceLike): Promise<void> {
  if (!device.opened) {
    await device.open();
  }
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }
  const found = findUsbPrinterEndpoint(device);
  if (!found) {
    throw new Error('Could not find a bulk OUT endpoint on this USB device.');
  }
  await device.claimInterface(found.interfaceNumber);
  activeUsbDevice = device;
  activeUsbInterfaceNumber = found.interfaceNumber;
  activeUsbOutEndpoint = found.endpointNumber;
}

export async function connectUsbPrinter(): Promise<string> {
  if (!isWebUsbSupported()) {
    throw new Error('WebUSB is not supported in this browser. Use Google Chrome or Microsoft Edge over HTTPS.');
  }

  const usb = (navigator as any).usb;
  // Filter classCode 7 (Printer) plus empty fallback so vendor-specific printers appear too
  let device: UsbDeviceLike;
  try {
    device = await usb.requestDevice({ filters: [{ classCode: 7 }] });
  } catch (err: any) {
    // If user cancelled, propagate; otherwise retry with open filter
    if (err?.name === 'NotFoundError') {
      throw err;
    }
    device = await usb.requestDevice({ filters: [] });
  }

  await openAndClaimUsbDevice(device);

  return (
    [device.manufacturerName, device.productName].filter(Boolean).join(' ') ||
    `USB Thermal Printer (${device.vendorId.toString(16)}:${device.productId.toString(16)})`
  );
}

export async function disconnectUsbPrinter(): Promise<void> {
  if (activeUsbDevice) {
    try {
      await activeUsbDevice.close();
    } catch {
      // Ignore
    }
    activeUsbDevice = null;
    activeUsbInterfaceNumber = null;
    activeUsbOutEndpoint = null;
  }
}

async function ensureUsbDeviceOpen(): Promise<{ device: UsbDeviceLike; endpoint: number }> {
  if (activeUsbDevice && activeUsbDevice.opened && activeUsbOutEndpoint !== null) {
    return { device: activeUsbDevice, endpoint: activeUsbOutEndpoint };
  }

  if (!isWebUsbSupported()) {
    throw new Error('WebUSB not supported');
  }

  const usb = (navigator as any).usb;
  const devices: UsbDeviceLike[] = await usb.getDevices();
  if (devices.length > 0) {
    await openAndClaimUsbDevice(devices[0]);
    if (activeUsbDevice && activeUsbOutEndpoint !== null) {
      return { device: activeUsbDevice, endpoint: activeUsbOutEndpoint };
    }
  }

  throw new Error('No USB thermal printer connected. Connect it in Settings > Printers.');
}

export async function writeRawBytes(
  bytes: Uint8Array,
  mode: 'WEB_SERIAL' | 'WEB_USB',
  baudRate = 9600,
): Promise<void> {
  if (mode === 'WEB_SERIAL') {
    const port = await ensureSerialPortOpen(baudRate);
    if (!port.writable) {
      throw new Error('Serial printer stream is not writable.');
    }
    const writer = port.writable.getWriter();
    try {
      // Write in small chunks to prevent buffer overrun on thermal printers
      const chunkSize = 256;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        await writer.write(bytes.slice(offset, offset + chunkSize));
      }
    } finally {
      writer.releaseLock();
    }
    return;
  }

  const { device, endpoint } = await ensureUsbDeviceOpen();
  const chunkSize = 512;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.slice(offset, offset + chunkSize);
    await device.transferOut(endpoint, slice);
  }
}
