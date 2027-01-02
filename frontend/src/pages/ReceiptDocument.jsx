import AppIcon from '../components/AppIcon.jsx';
import UnitKindIcon from '../icons/studio/UnitKindIcon.jsx';
import { amountInWords, dayLabel, euro } from '../utils/rentalReceipts.js';
import { printedMonths, ReceiptMark } from './ReceiptCode.jsx';
import '../styles/receiptDocument.css';

// The document has its own palette, including the Studio mark. No remote
// branding assets or colour filters on the QR are needed at print time.
function StudioMark() {
  return <svg viewBox="0 0 40 40" className="receipt-brand" role="img" aria-label="Flussio">
    <rect x="1" width="38" height="40" rx="12" fill="currentColor"/>
    <path d="M10.5 11.5h18m-18 9h13m-13 9h6" stroke="white" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
}

function ReceiptCopy({ receipt, label, locale, archive, monochrome }) {
  // Only print the fields selected below. In particular never spread the
  // snapshot or consult the live register when reprinting an older receipt.
  const { snapshot, code, issued_on, kind, cents, method } = receipt;
  const { company, tenant, unit, unit_kind, location, lines } = snapshot;
  const deposit = kind === 'deposit';
  const payment = euro(cents);
  const months = !deposit && printedMonths(lines, locale);
  return <section className="rent-copy" data-copy={archive ? 'archive' : 'client'}
    data-tone={monochrome ? 'mono' : 'color'} aria-label={label(archive ? 'officeCopy' : 'clientCopy')}>
    <div className="rc-head">
      <StudioMark/>
      <div>
        <strong className="rc-title">{label('receiptTitle')}</strong>
        <span className="rc-reason">{label(deposit ? 'receiptDeposit' : 'receiptRent')}</span>
      </div>
      <div className="rc-issue">
        <span>{company && <>{company} · </>}{label(archive ? 'officeCopy' : 'clientCopy')}</span>
        <strong>{dayLabel(issued_on)}</strong>
      </div>
    </div>
    <div className="rc-summary">
      <div>
        <span className="rc-caption">{label('receivedFrom')}</span>
        <strong className="rc-payer" data-long={tenant.length > 35 || undefined}>{tenant}</strong>
      </div>
      <div className="rc-amount">
        <span className="rc-caption">{label('receiptAmount')}</span>
        <strong data-digits={payment.length > 15 ? 'many' : payment.length > 11 ? 'medium' : undefined}>{payment}</strong>
        <span lang="it">{amountInWords(cents)}</span>
      </div>
    </div>
    <div className="rc-details" data-deposit={deposit || undefined}>
      <div className="rc-field rc-unit">
        <UnitKindIcon kind={unit_kind} monochrome={monochrome}/>
        <div>
          <span className="rc-caption">{label('unit')}</span>
          <strong>{unit}</strong>
          {location && <span className="rc-location">{location}</span>}
        </div>
      </div>
      {months && <div className="rc-field rc-months">
        <AppIcon name="calendar"/>
        <div>
          <span className="rc-caption">{label('periods')}</span>
          <strong className="receipt-months">{months}</strong>
        </div>
      </div>}
      <div className="rc-field rc-method">
        <AppIcon name={method === 'bank' ? 'bank' : 'wallet'}/>
        <div>
          <span className="rc-caption">{label('receiptPayment')}</span>
          <strong>{label('method_' + method)}</strong>
        </div>
      </div>
    </div>
    <div className="rc-foot">
      <ReceiptMark code={code}/>
      <div className="rc-code">
        <span className="rc-caption">{label('receiptCode')}</span>
        <strong>{code}</strong>
        {archive && <span className="rc-internal">
          {label('internalNumber')} {receipt.internal_number}{receipt.operator_name && <> · {receipt.operator_name}</>}
        </span>}
      </div>
      <div className="rc-sign">{label('receiptSignature')}</div>
    </div>
  </section>;
}

// Use the same markup for both surfaces. Client-only mode does not mount
// an archive copy, so there is no hidden archive text in the exported PDF.
export function ReceiptSheet({ receipt, label, locale = 'it', archive = false, monochrome = false,
  extended = false, preview = false, sheetRef }) {
  const props = { receipt, label, locale, monochrome };
  return <div ref={sheetRef} className={preview ? 'receipt-preview' : 'rent-print-sheet receipt-paper'}
    data-extended={extended || undefined} aria-hidden={preview ? undefined : true}>
    <ReceiptCopy {...props}/>
    {archive && <>
      <div className="rc-cut" aria-hidden="true"/>
      <ReceiptCopy {...props} archive/>
    </>}
  </div>;
}
