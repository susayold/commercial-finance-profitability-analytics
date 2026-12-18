(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = window.NOVABITE_WORKBOOK;
  const model = window.NOVABITE_MODEL;
  const state = { language: 'en', sheet: '06_Closing', address: 'D23', rowPage: 0 };
  const PAGE_SIZE = 38;

  function tr(en, vi) { return state.language === 'vi' ? vi : en; }
  const number = (value, signed = false) => {
    if (value === null || value === undefined) return '—';
    const abs = new Intl.NumberFormat(tr('en-US', 'vi-VN')).format(Math.abs(value));
    return value < 0 ? '−' + abs : (value > 0 && signed ? '+' : '') + abs;
  };

  const translated = Array.from(document.querySelectorAll('[data-vi]'), node => [node, node.textContent, node.dataset.vi]);
  document.querySelector('.lang-group').addEventListener('click', ({target}) => {
    if (!['lang-vi', 'lang-en'].includes(target.id)) return;
    state.language = target.id.substring(5);
    document.documentElement.lang = state.language;
    for (const [node, en, vi] of translated) node.textContent = tr(en, vi);
    $('lang-vi').setAttribute('aria-pressed', state.language === 'vi');
    $('lang-en').setAttribute('aria-pressed', state.language === 'en');
    renderScenario();
    renderBook();
  });

  const inputs = { includeB: $('include-b'), grniBInBase: $('grni-b'), receiptsSupported: $('receipts') };
  function scenarioState() { return Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.checked])); }

  function renderScenario() {
    const current = scenarioState();
    const scenario = model.calculate(current);
    const open = scenario.status === 'OPEN';
    inputs.grniBInBase.disabled = !current.includeB;
    document.querySelectorAll('[data-preset]').forEach(button => {
      const preset = model.PRESETS[button.dataset.preset];
      button.setAttribute('aria-pressed', Object.keys(preset).every(key =>
        key === 'grniBInBase' && !current.includeB && !preset.includeB || preset[key] === current[key]
      ));
    });
    $('gate-status').dataset.open = String(open);
    $('gate-status').textContent = open ? tr('OPEN · NO PAYABLE', 'CHƯA ĐỦ CHỨNG TỪ') : tr('TRAINING ONLY', 'CHỈ GIẢ LẬP');
    $('payable').textContent = number(scenario.buyerPayable);
    $('settlement').textContent = number(scenario.trueUp, true);
    $('nwc').textContent = number(scenario.nwcDelta, true);
    const keys = [['stock-a', 'grni-a', 'net-a'], ['stock-b', 'new-grni-b', 'net-b']];
    keys.forEach((group, idx) => {
      const row = scenario.rows && scenario.rows[idx];
      [row?.inventory, row?.incrementalGRNI, row?.nwc].forEach((value, k) => {
        $(group[k]).textContent = number(value, true);
      });
    });
    const note = $('scenario-note');
    note.dataset.open = String(open);
    if (open) note.textContent = tr('Missing goods receipt: the scenario withholds payable, true-up and NWC. RQ-05 stays open.', 'Thiếu chứng từ nhận hàng: không hiển thị khoản thanh toán, điều chỉnh và NWC mô phỏng. RQ-05 vẫn mở.');
    else if (!current.includeB) note.textContent = tr('PO A only: +100 inventory is offset by +100 new GRNI. RQ-05 stays open.', 'Chỉ PO A: +100 tồn kho bù trừ +100 GRNI tăng thêm. RQ-05 vẫn mở.');
    else if (!current.grniBInBase) note.textContent = tr('What-if: both GRNI balances are new, offsetting all 150 of restored inventory. RQ-05 stays open.', 'Giả định: cả hai khoản GRNI đều tăng thêm, bù trừ 150 tồn kho được ghi nhận lại. RQ-05 vẫn mở.');
    else note.textContent = tr('Reference: PO A nets to zero; PO B adds 50 to NWC. RQ-05 remains open in the original case.', 'Tham chiếu: PO A bù trừ, PO B làm tăng NWC 50. RQ-05 của hồ sơ gốc vẫn mở.');
  }

  $('settings').addEventListener('submit', event => event.preventDefault());
  Object.values(inputs).forEach(input => input.addEventListener('change', renderScenario));
  $('presets').addEventListener('click', event => {
    const button = event.target.closest('[data-preset]');
    if (!button) return;
    Object.entries(model.PRESETS[button.dataset.preset]).forEach(([key, value]) => { inputs[key].checked = value; });
    renderScenario();
  });
  renderScenario();

  function columnIndex(label) {
    return [...label].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  }
  function columnName(index) {
    let out = '';
    for (let i = index; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
    return out;
  }
  function coordinates(address) {
    const [, col, row] = /^([A-Z]+)([0-9]+)$/.exec(address);
    return [columnIndex(col), Number(row)];
  }
  function cellValue(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'number') return new Intl.NumberFormat(tr('en-US', 'vi-VN'), { useGrouping: false, maximumFractionDigits: 12 }).format(value);
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    return String(value);
  }

  if (!data || !Array.isArray(data.sheets)) {
    $('jump-warning').textContent = 'Workbook snapshot did not load. The original XLSX is still available for download.';
    return;
  }
  const sheets = new Map(data.sheets.map(sheet => {
    let width = 1;
    let height = 1;
    for (const key in sheet.cells) {
      const [col, row] = coordinates(key);
      width = Math.max(width, col);
      height = Math.max(height, row);
    }
    const option = document.createElement('option');
    option.value = option.textContent = sheet.name;
    $('sheet-select').append(option);
    return [sheet.name, { ...sheet, width, height }];
  }));
  $('source-hash').textContent = data.sha256;

  function inspect(address) {
    const sheet = sheets.get(state.sheet);
    const cell = sheet.cells[address];
    state.address = address;
    $('cell-address').value = address;
    $('selected-cell').textContent = state.sheet + '!' + address;
    $('selected-value').textContent = cellValue(cell?.[0]);
    $('selected-formula').textContent = cell?.[1] ?? (
      cell ? tr('Stored input or label · no formula', 'Giá trị nhập hoặc nhãn · không có công thức')
        : tr('Empty cell in the XLSX snapshot', 'Ô trống trong bản xem XLSX')
    );
    $('workbook-grid').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    $('workbook-grid').querySelector('[data-address="' + address + '"]')?.setAttribute('aria-pressed', 'true');
  }

  function renderBook() {
    const sheet = sheets.get(state.sheet);
    if (!sheet) return;
    const grid = $('workbook-grid');
    $('sheet-select').value = state.sheet;
    const head = grid.createTHead();
    head.replaceChildren();
    const labels = head.insertRow();
    const corner = document.createElement('th');
    corner.scope = 'col'; corner.textContent = '#'; labels.append(corner);
    for (let c = 1; c <= sheet.width; c++) {
      const label = document.createElement('th');
      label.scope = 'col'; label.textContent = columnName(c); labels.append(label);
    }
    const body = grid.tBodies[0] ?? grid.createTBody();
    body.replaceChildren();
    const start = state.rowPage * PAGE_SIZE + 1;
    const stop = Math.min(start + PAGE_SIZE - 1, sheet.height);
    for (let r = start; r <= stop; r++) {
      const row = body.insertRow();
      const label = document.createElement('th');
      label.scope = 'row'; label.textContent = r; row.append(label);
      for (let c = 1; c <= sheet.width; c++) {
        const address = columnName(c) + r;
        const cell = sheet.cells[address];
        const td = row.insertCell();
        if (!cell) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.address = address;
        button.dataset.calculated = Boolean(cell[1]);
        button.textContent = cellValue(cell[0]);
        button.setAttribute('aria-label', address + ': ' + button.textContent);
        button.setAttribute('aria-pressed', 'false');
        td.append(button);
      }
    }
    $('page-status').textContent = tr('Rows ', 'Dòng ') + start + '–' + stop + ' / ' + sheet.height;
    $('prev').disabled = state.rowPage === 0;
    $('next-page').disabled = stop >= sheet.height;
    inspect(state.address);
  }

  function jumpTo(sheetName, supplied, focus = false) {
    const sheet = sheets.get(sheetName);
    const address = supplied.toUpperCase().trim().replaceAll('$', '');
    if (!sheet || !/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(address)) {
      $('jump-warning').textContent = tr('Enter an Excel grid address, for example D23.', 'Nhập địa chỉ ô Excel, ví dụ D23.');
      return;
    }
    const [col, row] = coordinates(address);
    if (col > sheet.width || row > sheet.height) {
      $('jump-warning').textContent = tr('That address is outside the displayed range.', 'Địa chỉ nằm ngoài phạm vi hiển thị.');
      return;
    }
    $('jump-warning').textContent = '';
    state.sheet = sheetName;
    state.address = address;
    state.rowPage = Math.floor((row - 1) / PAGE_SIZE);
    renderBook();
    if (focus) {
      const cell = $('workbook-grid').querySelector('[data-address="' + address + '"]');
      if (cell) { cell.scrollIntoView({ block: 'nearest', inline: 'nearest' }); cell.focus({ preventScroll: true }); }
    }
  }

  $('workbook-grid').addEventListener('click', ({target}) => {
    const cell = target.closest('[data-address]');
    if (cell) { $('jump-warning').textContent = ''; inspect(cell.dataset.address); }
  });
  $('sheet-select').addEventListener('change', () => jumpTo($('sheet-select').value, 'A1'));
  $('jump').addEventListener('click', () => jumpTo(state.sheet, $('cell-address').value, true));
  $('cell-address').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); jumpTo(state.sheet, $('cell-address').value, true); }
  });
  document.querySelector('.workbook-shortcuts').addEventListener('click', ({target}) => {
    if (target.dataset.cell) jumpTo(...target.dataset.cell.split('!'));
  });
  function page(step) {
    state.rowPage += step;
    const first = state.rowPage * PAGE_SIZE + 1;
    state.address = 'A' + first;
    renderBook();
    document.querySelector('.sheet-scroll').scrollTop = 0;
  }
  $('prev').addEventListener('click', () => page(-1));
  $('next-page').addEventListener('click', () => page(1));
  renderBook();
}());
