// Plan 41 L16: prints a new VAPID key pair for web push. Put the three lines into the environment
// (Vercel → Settings → Environment Variables, and the local env file for local work). The private
// key is a secret: never commit it. Changing the keys later turns push off on every device until
// people turn it on again.
import webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@example.com");
