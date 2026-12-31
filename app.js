const DB_NAME = "mercadinho-sousa-financeiro";
const DB_VERSION = 1;
let db;
let debtsCache = [];
let toastTimer;

const $ = (id) => document.getElementById(id);
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const money = (n) => Number(n || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateBR = (s) => s ? new Date(`${s}T12:00:00`).toLocaleDateString("pt-BR") : "—";
const parseMoney = (v) => {
  let s = String(v || "").trim().replace(/[R$\s]/g,"");
  if (s.includes(",")) s = s.replace(/\./g,"").replace(",",".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n*100)/100 : NaN;
};
// Máscara monetária: o usuário digita somente números e o campo organiza centavos,
// separadores de milhar e vírgula automaticamente (ex.: 123456 -> 1.234,56).
const formatCurrencyInput = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  const cents = Number(digits);
  return (cents / 100).toLocaleString("pt-BR", {minimumFractionDigits: 2, maximumFractionDigits: 2});
};
function applyCurrencyMask(input) {
  input.addEventListener("input", () => {
    const formatted = formatCurrencyInput(input.value);
    input.value = formatted;
    // Mantém o cursor no fim, comportamento simples e previsível em celulares.
    if (typeof input.setSelectionRange === "function") {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  });
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{
      const d=req.result;
      if(!d.objectStoreNames.contains("transactions")) d.createObjectStore("transactions",{keyPath:"id"});
      if(!d.objectStoreNames.contains("debts")) d.createObjectStore("debts",{keyPath:"id"});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function store(name,mode="readonly"){return db.transaction(name,mode).objectStore(name)}
function all(name){return new Promise((resolve,reject)=>{const r=store(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function put(name,value){return new Promise((resolve,reject)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).put(value);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}
function remove(name,id){return new Promise((resolve,reject)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function newId(){return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`}
function showToast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2600)}
function openDialog(id){$(id).showModal()}
function closeDialog(id){$(id).close()}
function sum(arr,fn){return arr.reduce((a,x)=>a+fn(x),0)}

async function refresh(){
  const [transactions,debts]=await Promise.all([all("transactions"),all("debts")]);
  debtsCache=debts;
  const income= sum(transactions.filter(x=>x.type==="income"),x=>x.amount);
  const expense= sum(transactions.filter(x=>x.type==="expense"),x=>x.amount);
  const open= sum(debts,x=>Math.max(0,x.amount-sum(x.payments||[],p=>p.amount)));
  $("balanceValue").textContent=money(income-expense);
  $("incomeValue").textContent=money(income);
  $("expenseValue").textContent=money(expense);
  $("debtValue").textContent=money(open);
  $("incomeCount").textContent=`${transactions.filter(x=>x.type==="income").length} registros`;
  $("expenseCount").textContent=`${transactions.filter(x=>x.type==="expense").length} registros`;
  const pending=debts.filter(x=>remaining(x)>0.001).length;
  $("debtCount").textContent=`${pending} registros pendentes`;
  $("openDebtTotal").textContent=money(open);
  $("openDebtCount").textContent=pending;
  renderTransactions(transactions);
  renderDebts(debts);
  renderRecent(transactions);
}
function remaining(d){return Math.max(0,Math.round((d.amount-sum(d.payments||[],p=>p.amount))*100)/100)}
function renderRecent(items){
  const list=$("recentList");
  const sorted=[...items].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt).slice(0,5);
  list.className="record-list"+(sorted.length?"":" empty-state");
  list.innerHTML=sorted.length?sorted.map(x=>transactionHTML(x,false)).join(""):"Nenhuma movimentação registrada ainda.";
}
function transactionHTML(x,withActions=true){
  const isIn=x.type==="income";
  return `<article class="record"><div class="record-main"><div class="record-title">${esc(x.description)}</div><div class="record-sub">${dateBR(x.date)} · ${isIn?"Entrada":"Saída"}${x.note?` · ${esc(x.note)}`:""}</div></div><div class="record-right"><div class="record-amount ${isIn?"positive":"negative"}">${isIn?"+":"−"} ${money(x.amount)}</div>${withActions?`<div class="record-actions"><button class="mini-button" data-edit-transaction="${x.id}">Editar</button><button class="mini-button" data-delete-transaction="${x.id}">Excluir</button></div>`:""}</div></article>`;
}
function renderTransactions(items){
  const q=$("transactionSearch").value.trim().toLowerCase();
  const type=$("transactionType").value;
  const from=$("transactionDateFrom").value;
  const to=$("transactionDateTo").value;
  const filtered=items.filter(x=>(type==="all"||x.type===type)&&x.description.toLowerCase().includes(q)&&(!from||x.date>=from)&&(!to||x.date<=to)).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);
  const el=$("transactionList");el.className="record-list"+(filtered.length?"":" empty-state");
  el.innerHTML=filtered.length?filtered.map(x=>transactionHTML(x)).join(""):"Nenhuma movimentação encontrada.";
}
function renderDebts(items){
  const q=$("debtSearch").value.trim().toLowerCase();
  const status=$("debtStatus").value;
  const filtered=items.filter(x=>x.person.toLowerCase().includes(q)&&(status==="all"||(status==="paid"?remaining(x)<=0.001:remaining(x)>0.001))).sort((a,b)=>b.date.localeCompare(a.date));
  const el=$("debtList");el.className="record-list"+(filtered.length?"":" empty-state");
  el.innerHTML=filtered.length?filtered.map(d=>{
    const left=remaining(d),paid=left<=0.001;
    return `<article class="record"><div class="record-main"><div class="record-title">${esc(d.person)}</div><div class="record-sub">${dateBR(d.date)}${d.dueDate?` · Vencimento: ${dateBR(d.dueDate)}`:""}</div><div style="margin-top:7px"><span class="pill ${paid?"pill-paid":"pill-open"}">${paid?"Pago":"Pendente"}</span></div></div><div class="record-right"><div class="record-amount">${money(d.amount)}</div><div class="record-sub">Restante: <b>${money(left)}</b></div><div class="record-actions"><button class="mini-button" data-detail-debt="${d.id}">Detalhes</button>${!paid?`<button class="mini-button" data-pay-debt="${d.id}">Receber</button>`:""}</div></div></article>`;
  }).join(""):"Nenhum fiado encontrado.";
}
function showTab(tab){
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
  ["home","transactions","debts","backup"].forEach(x=>$(`${x}Panel`).classList.toggle("hidden",x!==tab));
  if(tab==="transactions") refresh();
  if(tab==="debts") refresh();
}
function resetTransactionForm(type="income"){
  $("transactionForm").reset();$("transactionId").value="";$("transactionFormType").value=type;$("transactionDate").value=todayISO();
  $("transactionDialogTitle").textContent=type==="income"?"Nova entrada":"Nova saída";
}
function openTransaction(type="income",item=null){
  resetTransactionForm(type);
  if(item){$("transactionId").value=item.id;$("transactionFormType").value=item.type;$("transactionDescription").value=item.description;$("transactionAmount").value=formatCurrencyInput(Math.round(item.amount*100));$("transactionDate").value=item.date;$("transactionNote").value=item.note||"";$("transactionDialogTitle").textContent="Editar movimentação";}
  openDialog("transactionDialog");
}
async function saveTransaction(e){
  e.preventDefault();
  const amount=parseMoney($("transactionAmount").value);
  if(!Number.isFinite(amount)||amount<=0){showToast("Informe um valor válido.");return}
  const id=$("transactionId").value||newId();
  await put("transactions",{id,type:$("transactionFormType").value,description:$("transactionDescription").value.trim(),amount,date:$("transactionDate").value,note:$("transactionNote").value.trim(),createdAt:Date.now()});
  closeDialog("transactionDialog");await refresh();showToast("Movimentação salva!");
}
function openDebt(){ $("debtForm").reset();$("debtDate").value=todayISO();$("debtDueDate").value="";openDialog("debtDialog")}
async function saveDebt(e){
  e.preventDefault();const amount=parseMoney($("debtAmount").value);
  if(!Number.isFinite(amount)||amount<=0){showToast("Informe um valor válido.");return}
  await put("debts",{id:newId(),person:$("debtPerson").value.trim(),amount,date:$("debtDate").value,dueDate:$("debtDueDate").value,note:$("debtNote").value.trim(),payments:[],createdAt:Date.now()});
  closeDialog("debtDialog");await refresh();showToast("Fiado registrado!");
}
function openPayment(id){
  const d=debtsCache.find(x=>x.id===id);if(!d)return;
  $("paymentForm").reset();$("paymentDebtId").value=id;$("paymentDate").value=todayISO();$("paymentAmount").value=formatCurrencyInput(Math.round(remaining(d)*100));
  $("paymentDebtInfo").textContent=`${d.person} · Restante: ${money(remaining(d))}`;
  openDialog("paymentDialog");
}
async function savePayment(e){
  e.preventDefault();const d=debtsCache.find(x=>x.id===$("paymentDebtId").value);if(!d)return;
  const amount=parseMoney($("paymentAmount").value),left=remaining(d);
  if(!Number.isFinite(amount)||amount<=0){showToast("Informe um valor válido.");return}
  if(amount>left+0.001){showToast("O pagamento não pode ser maior que o valor restante.");return}
  const payment={id:newId(),amount,date:$("paymentDate").value,payer:$("paymentPayer").value.trim(),note:$("paymentNote").value.trim(),createdAt:Date.now()};
  d.payments=d.payments||[];d.payments.push(payment);
  await put("debts",d);
  // O recebimento também entra automaticamente no caixa como entrada.
  await put("transactions",{id:`fiado-${payment.id}`,type:"income",description:`Recebimento de fiado — ${d.person}`,amount,date:payment.date,note:payment.payer?`Pago por: ${payment.payer}${payment.note?` · ${payment.note}`:""}`:(payment.note||"Recebimento de fiado"),createdAt:payment.createdAt});
  closeDialog("paymentDialog");await refresh();showToast("Pagamento registrado e lançado nas entradas!");
}
function openDebtDetail(id){
  const d=debtsCache.find(x=>x.id===id);if(!d)return;
  $("detailTitle").textContent=d.person;
  const paid=sum(d.payments||[],p=>p.amount);
  $("debtDetailContent").innerHTML=`<div class="detail-stat"><span>Valor original</span><b>${money(d.amount)}</b></div><div class="detail-stat"><span>Data do fiado</span><b>${dateBR(d.date)}</b></div><div class="detail-stat"><span>Já recebido</span><b class="positive">${money(paid)}</b></div><div class="detail-stat"><span>Valor restante</span><b>${money(remaining(d))}</b></div>${d.dueDate?`<div class="detail-stat"><span>Vencimento</span><b>${dateBR(d.dueDate)}</b></div>`:""}${d.note?`<p class="muted">${esc(d.note)}</p>`:""}<h3 style="font-size:14px;margin:18px 0 6px">Histórico de pagamentos</h3>${(d.payments||[]).length?d.payments.map(p=>`<div class="payment-line"><strong>${money(p.amount)} · ${dateBR(p.date)}</strong>${p.payer?`Pago por: ${esc(p.payer)}<br>`:""}${p.note?esc(p.note):""}</div>`).join(""):'<p class="muted" style="font-size:12px">Nenhum pagamento registrado.</p>'}`;
  $("detailPayBtn").dataset.id=id;$("detailPayBtn").classList.toggle("hidden",remaining(d)<=0.001);openDialog("detailDialog");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function generateDailyReport() {
  const button = $("dailyReportBtn");
  button.disabled = true;
  button.textContent = "Gerando PDF…";
  try {
    const date = $("reportDate").value || todayISO();
    const [transactions, debts] = await Promise.all([all("transactions"), all("debts")]);
    const dayTransactions = transactions.filter(item => item.date === date).sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0));
    const dayDebts = debts.filter(item => item.date === date).sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0));
    const incomes = dayTransactions.filter(item => item.type === "income");
    const expenses = dayTransactions.filter(item => item.type === "expense");
    const totalIncome = sum(incomes, item => Number(item.amount) || 0);
    const totalExpense = sum(expenses, item => Number(item.amount) || 0);
    const net = totalIncome - totalExpense;
    const totalDebtIssued = sum(dayDebts, item => Number(item.amount) || 0);
    const paymentsReceived = sum(dayDebts, debt => sum((debt.payments || []).filter(payment => payment.date === date), payment => Number(payment.amount) || 0));
    if (!window.jspdf || !window.jspdf.jsPDF) throw new Error("Biblioteca de PDF não carregada.");
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({orientation:"portrait",unit:"mm",format:"a4"});
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const left = 15, right = pageWidth - 15;
    let y = 17;
    const blue = [18,100,163], dark = [23,37,54], muted = [105,119,133];
    const addPageIfNeeded = (height=8) => { if (y + height > pageHeight - 16) { pdf.addPage(); y = 17; } };
    const line = (label, value, opts={}) => {
      addPageIfNeeded(8);
      pdf.setFont("helvetica", opts.bold ? "bold" : "normal");
      pdf.setFontSize(opts.size || 9);
      pdf.setTextColor(...(opts.color || dark));
      pdf.text(String(label), left, y);
      pdf.text(String(value), right, y, {align:"right"});
      y += opts.gap || 6;
    };
    const section = (title) => {
      addPageIfNeeded(13); y += 4;
      pdf.setFillColor(235,243,249); pdf.roundedRect(left,y-5,pageWidth-30,9,1,1,"F");
      pdf.setFont("helvetica","bold"); pdf.setFontSize(10); pdf.setTextColor(...blue);
      pdf.text(title,left+3,y+1); y += 11;
    };
    const wrapped = (value, width) => pdf.splitTextToSize(String(value || "—"), width);
    const row = (cells, widths, opts={}) => {
      const lines = cells.map((v,i)=>wrapped(v,widths[i]-3));
      const count = Math.max(...lines.map(a=>a.length));
      const h = Math.max(7,count*4.1+2); addPageIfNeeded(h);
      if (opts.header) { pdf.setFillColor(235,243,249); pdf.rect(left,y-4,pageWidth-30,h,"F"); }
      pdf.setFont("helvetica",opts.header?"bold":"normal"); pdf.setFontSize(opts.header?7.5:7.2); pdf.setTextColor(...(opts.header?blue:dark));
      let x=left;
      lines.forEach((arr,i)=>{ pdf.text(arr,x+1,y); x+=widths[i]; });
      y+=h;
      pdf.setDrawColor(225,231,236); pdf.line(left,y-1,right,y-1);
    };
    pdf.setFont("helvetica","bold"); pdf.setFontSize(19); pdf.setTextColor(...blue);
    pdf.text("Mercadinho Sousa",left,y); y+=7;
    pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(...muted);
    pdf.text("Relatório diário de movimentações financeiras",left,y); y+=6;
    pdf.setFont("helvetica","bold"); pdf.setTextColor(...dark);
    pdf.text("Data: "+dateBR(date),left,y); y+=7;
    pdf.setDrawColor(...blue); pdf.setLineWidth(.7); pdf.line(left,y,right,y); y+=8;
    section("RESUMO DO DIA");
    line("Total de entradas",money(totalIncome),{bold:true,color:[22,128,91]});
    line("Total de saídas",money(totalExpense),{bold:true,color:[182,69,58]});
    line("Resultado líquido (entradas − saídas)",money(net),{bold:true,size:10,gap:8});
    section("1. MOVIMENTAÇÕES DE CAIXA");
    const txWidths=[64,25,31,60];
    row(["Descrição","Tipo","Valor","Observação"],txWidths,{header:true});
    if(!dayTransactions.length) row(["Nenhuma movimentação nesta data","","",""],txWidths);
    dayTransactions.forEach(item=>row([item.description,item.type==="income"?"Entrada":"Saída",(item.type==="income"?"+ ":"− ")+money(item.amount),item.note||"—"],txWidths));
    section("2. FIADOS CADASTRADOS NO DIA");
    pdf.setFont("helvetica","normal"); pdf.setFontSize(8); pdf.setTextColor(...muted);
    const info=wrapped("Fiados concedidos são apresentados separadamente e não entram no total de entradas do caixa.",pageWidth-30);
    pdf.text(info,left,y); y+=info.length*4+4;
    const debtWidths=[43,23,35,35,44];
    row(["Cliente","Data","Valor original","Recebido*","Saldo atual*"],debtWidths,{header:true});
    if(!dayDebts.length) row(["Nenhum fiado cadastrado","","","",""],debtWidths);
    dayDebts.forEach(debt=>row([debt.person,dateBR(debt.date),money(debt.amount),money(sum(debt.payments||[],p=>p.amount)),money(remaining(debt))],debtWidths));
    section("3. RESUMO E CÁLCULOS FINAIS");
    line("Entradas do dia",money(totalIncome));
    line("(−) Saídas do dia",money(totalExpense));
    line("Saldo líquido do dia",money(net),{bold:true,size:10,gap:8});
    line("Pagamentos de fiado recebidos nesta data",money(paymentsReceived));
    line("Novos fiados concedidos nesta data (fora do caixa)",money(totalDebtIssued));
    addPageIfNeeded(16); y+=5;
    pdf.setFont("helvetica","italic"); pdf.setFontSize(7); pdf.setTextColor(...muted);
    const note=wrapped("* Recebido e saldo atual dos fiados consideram o histórico completo até a emissão. Pagamentos de fiado já estão incluídos nas entradas. Relatório gerado em "+new Date().toLocaleString("pt-BR")+".",pageWidth-30);
    pdf.text(note,left,y);
    const pages=pdf.getNumberOfPages();
    for(let p=1;p<=pages;p++){pdf.setPage(p);pdf.setFont("helvetica","normal");pdf.setFontSize(7);pdf.setTextColor(...muted);pdf.text("Mercadinho Sousa · Página "+p+" de "+pages,right,pageHeight-8,{align:"right"});}
    const fileName = "relatorio-financeiro-" + date + ".pdf";
    const pdfData = pdf.output("datauristring").split(",")[1];
    const nativeFiles = window.Capacitor?.Plugins?.Filesystem;
    const nativeShare = window.Capacitor?.Plugins?.Share;
    if (window.Capacitor?.isNativePlatform?.() && nativeFiles && nativeShare) {
      const saved = await nativeFiles.writeFile({
        path: fileName,
        data: pdfData,
        directory: "DOCUMENTS",
        recursive: true
      });
      await nativeShare.share({
        title: "Relatório financeiro - Mercadinho Sousa",
        text: "Relatório diário de " + dateBR(date),
        url: saved.uri,
        dialogTitle: "Salvar ou compartilhar relatório PDF"
      });
      showToast("PDF criado. Escolha onde salvar ou compartilhar.");
    } else {
      const link = document.createElement("a");
      link.href = "data:application/pdf;base64," + pdfData;
      link.download = fileName;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast("PDF gerado. Verifique a pasta de downloads.");
    }
  } catch (err) {
    console.error(err);
    showToast("Não foi possível gerar o PDF. Tente novamente.");
  } finally {
    button.disabled = false;
    button.textContent = "Gerar PDF do dia";
  }
}
async function exportBackup(){
  const button = $("exportBtn");
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Preparando backup…";
  try {
    const data = {
      app: "Mercadinho Sousa Financeiro",
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions: await all("transactions"),
      debts: await all("debts")
    };
    const json = JSON.stringify(data, null, 2);
    const fileName = "backup-mercadinho-sousa-" + todayISO() + ".json";
    const nativeFiles = window.Capacitor?.Plugins?.Filesystem;
    const nativeShare = window.Capacitor?.Plugins?.Share;
    if (window.Capacitor?.isNativePlatform?.() && nativeFiles && nativeShare) {
      const saved = await nativeFiles.writeFile({
        path: fileName,
        data: json,
        directory: "DOCUMENTS",
        recursive: true
      });
      $("backupStatus").textContent = "Backup salvo no armazenamento do aparelho.";
      await nativeShare.share({
        title: "Backup - Mercadinho Sousa Financeiro",
        text: "Cópia de segurança dos dados financeiros.",
        url: saved.uri,
        dialogTitle: "Salvar ou compartilhar backup"
      });
      showToast("Backup criado. Escolha onde salvar ou compartilhar.");
    } else {
      const blob = new Blob([json], {type:"application/json"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $("backupStatus").textContent = "Backup preparado em " + new Date().toLocaleString("pt-BR") + ".";
      showToast("Backup gerado. Verifique os downloads.");
    }
  } catch (err) {
    console.error(err);
    $("backupStatus").textContent = "Não foi possível criar o backup.";
    showToast("Erro ao criar backup. Tente novamente.");
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}
async function importBackup(file){
  try{
    const data=JSON.parse(await file.text());
    if(!data||!Array.isArray(data.transactions)||!Array.isArray(data.debts))throw new Error("Arquivo inválido");
    for(const t of data.transactions){if(t.id&&["income","expense"].includes(t.type)&&Number.isFinite(Number(t.amount)))await put("transactions",{...t,amount:Number(t.amount)})}
    for(const d of data.debts){if(d.id&&d.person&&Number.isFinite(Number(d.amount)))await put("debts",{...d,amount:Number(d.amount),payments:Array.isArray(d.payments)?d.payments:[]})}
    await refresh();$("backupStatus").textContent="Backup importado com sucesso.";showToast("Backup restaurado!");
  }catch(err){showToast("Não foi possível importar esse arquivo.");}
  $("importFile").value="";
}

document.addEventListener("click",async e=>{
  const tab=e.target.closest("[data-tab]");if(tab)showTab(tab.dataset.tab);
  const goto=e.target.closest("[data-goto]");if(goto)showTab(goto.dataset.goto);
  const close=e.target.closest("[data-close]");if(close)closeDialog(close.dataset.close);
  const edit=e.target.closest("[data-edit-transaction]");if(edit){const t=(await all("transactions")).find(x=>x.id===edit.dataset.editTransaction);if(t)openTransaction(t.type,t)}
  const del=e.target.closest("[data-delete-transaction]");if(del&&confirm("Excluir esta movimentação?")){await remove("transactions",del.dataset.deleteTransaction);refresh();showToast("Movimentação excluída.")}
  const detail=e.target.closest("[data-detail-debt]");if(detail)openDebtDetail(detail.dataset.detailDebt);
  const pay=e.target.closest("[data-pay-debt]");if(pay)openPayment(pay.dataset.payDebt);
});
$("quickIncome").onclick=()=>openTransaction("income");
$("quickExpense").onclick=()=>openTransaction("expense");
$("quickDebt").onclick=openDebt;
$("addTransactionBtn").onclick=()=>openTransaction("income");
$("addDebtBtn").onclick=openDebt;
$("transactionForm").addEventListener("submit",saveTransaction);
$("debtForm").addEventListener("submit",saveDebt);
$("paymentForm").addEventListener("submit",savePayment);
["transactionAmount","debtAmount","paymentAmount"].forEach(id=>applyCurrencyMask($(id)));
$("detailPayBtn").onclick=()=>{const id=$("detailPayBtn").dataset.id;closeDialog("detailDialog");openPayment(id)};
$("transactionSearch").oninput=()=>all("transactions").then(renderTransactions);
$("transactionType").onchange=()=>all("transactions").then(renderTransactions);
$("transactionDateFrom").onchange=()=>all("transactions").then(renderTransactions);
$("transactionDateTo").onchange=()=>all("transactions").then(renderTransactions);
$("clearTransactionFilters").onclick=()=>{$("transactionSearch").value="";$("transactionType").value="all";$("transactionDateFrom").value="";$("transactionDateTo").value="";all("transactions").then(renderTransactions)};
$("debtSearch").oninput=()=>renderDebts(debtsCache);
$("debtStatus").onchange=()=>renderDebts(debtsCache);
$("exportBtn").onclick=exportBackup;
$("reportDate").value=todayISO();
$("dailyReportBtn").onclick=generateDailyReport;
$("importFile").onchange=e=>{if(e.target.files[0])importBackup(e.target.files[0])};

let installPrompt;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").classList.remove("hidden")});
$("installBtn").onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").classList.add("hidden")};
window.addEventListener("appinstalled",()=>showToast("Aplicativo instalado!"));

(async()=>{
  $("todayLabel").textContent=new Date().toLocaleDateString("pt-BR",{weekday:"long",day:"2-digit",month:"long",year:"numeric"});
  try{db=await openDB();await refresh()}catch(err){showToast("Erro ao abrir o banco de dados local.")}
  if("serviceWorker" in navigator && (location.protocol==="https:"||location.hostname==="localhost"))navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
})();