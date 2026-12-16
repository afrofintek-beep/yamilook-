// A4 single-line simulation. Hex strings use WinAnsi for Portuguese accents.
export function pdf(d){
  const money=n=>(n/100).toFixed(2).replace('.',',')+' Kz';
  const line=d.payload.lines[0];
  let stream='0.03 0.28 0.26 rg 0 705 595 137 re f\n';
  function write(x,y,size,value,color='0.08 0.2 0.23'){
    const hex=Array.from(String(value),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
    stream+=color+' rg BT /F '+size+' Tf '+x+' '+y+' Td <'+hex+'> Tj ET\n';
  }
  write(44,790,14,'SWEG   /   '+d.channel,'1 1 1');
  write(44,742,26,d.credit?'Nota de crédito integral':'Factura','1 1 1');
  write(355,742,16,d.payload.documentNo,'1 1 1');
  write(44,660,18,'DEMONSTRAÇÃO   |   SEM VALOR FISCAL','0.65 0.23 0');
  write(44,610,13,'Comerciante fictício: '+d.merchant);
  write(350,610,13,'Data: '+d.payload.documentDate);
  write(44,580,13,'Cliente: '+d.payload.companyName);
  write(350,580,13,'Pagamento: '+d.payment);
  if(d.credit) write(44,535,13,'Factura original: '+line.referenceInfo.reference+'   /   Devolução total');
  stream+='0.9 0.95 0.94 rg 40 450 515 40 re f\n';
  write(48,465,12,'Artigo');write(200,465,12,'Qtd.');write(260,465,12,'Preço unitário');write(415,465,12,'Subtotal');
  write(48,420,12,line.productDescription);write(200,420,12,line.quantity);
  write(260,420,12,money(line.unitPrice*100));write(415,420,12,money(d.base));
  write(260,365,12,'IVA simulado (14%)');write(415,365,12,money(d.tax));
  write(260,325,14,d.credit?'Total a creditar':'Total');write(415,325,14,money(d.total));
  write(44,80,12,'Documento fictício. Sem comunicação à AGT ou movimentação de fundos.');
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
  let file='%PDF-1.4\n';
  let table='xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj,i)=>{
    table+=String(file.length).padStart(10,'0')+' 00000 n \n';
    file+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  return new Blob([file,table,'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+file.length+'\n%%EOF\n'],{type:'application/pdf'});
}
