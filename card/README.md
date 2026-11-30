# NFC business card

- `index.html`: the page your NFC chip opens. Edit the `ME` block at the top of the script (LinkedIn, phone, Instagram).
- `print/card.html`: front and back of the physical card (3.5 x 2 in, with 0.125 in bleed). Add `#guides` to the URL to see the trim line.
- `print/front-600dpi.png`, `print/back-600dpi.png`, `print/yash-patil-card-print.pdf`: files to send to the printer.

NFC chip URL: `https://yash-patil-card.vercel.app/?src=nfc` (shows a "Tapped in" welcome).
QR code URL: `https://yash-patil-card.vercel.app/?src=qr`.
Write the chip with the free NFC Tools app: Write, Add a record, URL, paste the link, then hold the card to your phone. Lock it after you test.
