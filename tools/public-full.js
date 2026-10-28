// Полный сайт в интернет (через Tailscale Funnel): заявки и кабинет работают.
// Отличия от npm start: слушает только этот компьютер, cookie с флагом Secure (Funnel даёт HTTPS),
// не запускается, пока у учёток пароли по умолчанию. Лимиты частоты считают адрес из X-Forwarded-For.
//
//   npm run start:public
//   затем в другом окне:  tailscale funnel 3000
process.env.PCB_PUBLIC = "1";
await import("../server/index.js");
