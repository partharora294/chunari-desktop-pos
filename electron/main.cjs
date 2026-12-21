const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const DATA_DIR = 'C:\\ChunariEthnicStore';
const DB_FILE = path.join(DATA_DIR, 'database.json');
const CONTACTS_CSV = path.join(DATA_DIR, 'Chunari_Customer_Contacts.csv');
const SALES_CSV = path.join(DATA_DIR, 'Chunari_Sales_and_Ledgers.csv');

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (err) {
    console.error('Could not create C:\\ChunariEthnicStore:', err);
  }
}

let mainWindow = null;

function createWindow() {
  ensureDataDir();
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: 'Chunari The Ethnic Store — Desktop POS',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

// IPC: Read entire DB from C:\ChunariEthnicStore\database.json
ipcMain.handle('chunari:load-db', () => {
  ensureDataDir();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Error reading DB:', err);
  }
  return null;
});

// IPC: Real-time save of DB + auto-updated CSVs to C:\ChunariEthnicStore\
ipcMain.handle('chunari:save-db', (_, payload) => {
  ensureDataDir();
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(payload, null, 2), 'utf-8');

    if (Array.isArray(payload.billCustomers)) {
      const cLines = ['Customer Name,Phone Number,Date Added'];
      payload.billCustomers.forEach((c) => {
        const d = new Date(c.added_at).toLocaleDateString('en-IN');
        cLines.push(`"${String(c.name || '').replace(/"/g, '""')}",${c.phone},"${d}"`);
      });
      fs.writeFileSync(CONTACTS_CSV, cLines.join('\n'), 'utf-8');
    }

    if (Array.isArray(payload.sales)) {
      const sLines = [
        '=== SALES, CREDIT RECEIPTS & RETURNS REGISTER ===',
        'Date & Time,Entry Type,Payment Mode,Amount (INR),Details'
      ];
      payload.sales.forEach((s) => {
        const dt = new Date(s.created_at).toLocaleString('en-IN');
        const amt = s.type === 'RETURN' ? -s.amount : s.amount;
        sLines.push(`"${dt}",${s.type || 'SALE'},${s.payment_mode},${amt},"${String(s.note || '').replace(/"/g, '""')}"`);
      });
      sLines.push('');
      sLines.push('=== CUSTOMER CREDIT (UDHAAR) LEDGERS ===');
      sLines.push('Customer Name,Mobile Number,Pending Balance (INR),Last Updated');
      (payload.creditors || []).forEach((c) => {
        const dt = new Date(c.updated_at).toLocaleDateString('en-IN');
        sLines.push(`"${String(c.name || '').replace(/"/g, '""')}",${c.phone},${c.total_due},"${dt}"`);
      });
      fs.writeFileSync(SALES_CSV, sLines.join('\n'), 'utf-8');
    }

    return { ok: true, dir: DATA_DIR };
  } catch (err) {
    console.error('Error saving DB:', err);
    return { ok: false, error: err.message };
  }
});

// IPC: Save custom exported file directly to C:\ChunariEthnicStore\
ipcMain.handle('chunari:export-file', (_, { filename, content }) => {
  ensureDataDir();
  try {
    const filePath = path.join(DATA_DIR, filename);
    fs.writeFileSync(filePath, content, 'utf-8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// IPC: Open C:\ChunariEthnicStore folder in Windows File Explorer
ipcMain.handle('chunari:open-data-folder', () => {
  ensureDataDir();
  shell.openPath(DATA_DIR);
  return { ok: true };
});

// IPC: List all installed Windows printers (includes paired Bluetooth printers like ATPOS H-58BT)
ipcMain.handle('chunari:get-printers', async (event) => {
  try {
    const printers = await event.sender.getPrintersAsync();
    return { ok: true, printers };
  } catch (err) {
    return { ok: false, printers: [], error: err.message };
  }
});

// IPC: Direct Silent Bluetooth / Default Thermal Printing via Windows Print Spooler
ipcMain.handle('chunari:print-bluetooth', async (event, deviceName) => {
  return new Promise((resolve) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return resolve({ ok: false, error: 'Window not found' });

    const options = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' }
    };
    if (deviceName) {
      options.deviceName = deviceName;
    }

    win.webContents.print(options, (success, failureReason) => {
      if (!success) {
        resolve({ ok: false, error: failureReason || 'Bluetooth printer not ready' });
      } else {
        resolve({ ok: true });
      }
    });
  });
});

ipcMain.handle('chunari:open-external', (_, url) => {
  shell.openExternal(url);
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
