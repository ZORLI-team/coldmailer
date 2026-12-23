/**
 * The mail services whose servers the connect form fills in (CR-174), as each
 * documents them. Port 465 where the service takes it; the fields stay open
 * to change. Google signs in with OAuth instead, and Microsoft no longer
 * takes a password over SMTP and IMAP, so neither is here.
 */
import type { ConnectWord } from "./messages.ts";

export interface MailService {
  id: string;
  name: ConnectWord;
  smtpHost: string;
  smtpPort: string;
  imapHost: string;
  /** What to know before signing in. */
  hint: ConnectWord;
}

export const MAIL_SERVICES: readonly MailService[] = [
  {
    // https://www.zoho.com/mail/help/imap-access.html
    id: "zoho",
    name: "mailboxConnect.service.zoho",
    smtpHost: "smtppro.zoho.com",
    smtpPort: "465",
    imapHost: "imappro.zoho.com",
    hint: "mailboxConnect.service.zohoHint",
  },
  {
    // https://www.fastmail.com/help/articles/1500000278342/
    id: "fastmail",
    name: "mailboxConnect.service.fastmail",
    smtpHost: "smtp.fastmail.com",
    smtpPort: "465",
    imapHost: "imap.fastmail.com",
    hint: "mailboxConnect.service.appPassword",
  },
  {
    // https://www.namecheap.com/support/knowledgebase/article.aspx/1179/2175/
    id: "namecheap",
    name: "mailboxConnect.service.namecheap",
    smtpHost: "mail.privateemail.com",
    smtpPort: "465",
    imapHost: "mail.privateemail.com",
    hint: "mailboxConnect.service.mailboxPassword",
  },
  {
    // https://www.ionos.com/help/email/general-topics/ionos-mail-server-details-for-imap-pop3-and-smtp/
    id: "ionos",
    name: "mailboxConnect.service.ionos",
    smtpHost: "smtp.ionos.com",
    smtpPort: "465",
    imapHost: "imap.ionos.com",
    hint: "mailboxConnect.service.mailboxPassword",
  },
  {
    // https://support.apple.com/en-us/102525
    id: "icloud",
    name: "mailboxConnect.service.icloud",
    smtpHost: "smtp.mail.me.com",
    smtpPort: "587",
    imapHost: "imap.mail.me.com",
    hint: "mailboxConnect.service.appPassword",
  },
  {
    // https://help.yahoo.com/kb/SLN4075.html
    id: "yahoo",
    name: "mailboxConnect.service.yahoo",
    smtpHost: "smtp.mail.yahoo.com",
    smtpPort: "465",
    imapHost: "imap.mail.yahoo.com",
    hint: "mailboxConnect.service.appPassword",
  },
];

/** The choice for any host that is not listed. */
export const OTHER_SERVICE = "other";
