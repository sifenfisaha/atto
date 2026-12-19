import type { Metadata } from "next";
import Link from "next/link";

import { Contact, LegalPage, Section } from "@/components/legal";
import { LEGAL, PRODUCT } from "@/config";

export const metadata: Metadata = {
	title: "Privacy policy",
	description: `What ${PRODUCT} stores about you and your mail, where it is kept, who can reach it, and how to have it deleted.`,
	alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
	return (
		<LegalPage
			title="Privacy policy"
			intro={
				<p>
					{PRODUCT} is an email host, so it holds some of the most personal data
					there is. This page says what we store, why, where it is kept and how
					to have it deleted. {PRODUCT} is operated by {LEGAL.operator} ("we",
					"us"), who is responsible for this data. Reach us at{" "}
					<a
						href={`mailto:${LEGAL.contact}`}
						className="text-foreground underline underline-offset-4"
					>
						{LEGAL.contact}
					</a>
					.
				</p>
			}
		>
			<Section title="The short version">
				<ul>
					<li>We do not show ads, sell data, or scan mail to profile you.</li>
					<li>This site has no analytics and no tracking cookies.</li>
					<li>Your mail is stored on one server in Nuremberg, Germany.</li>
					<li>You can ask for your account and its mail to be deleted.</li>
				</ul>
			</Section>

			<Section title="What we store">
				<p>
					<strong>If you asked for access before sign-up opened.</strong> The
					email address you entered, and your name and domain if you gave them.
					We used these only to send you an invite.
				</p>
				<p>
					<strong>Your account.</strong> Your name, your email address, a hashed
					form of your password (we never store the password itself), and a
					profile picture if you upload one.
				</p>
				<p>
					<strong>Your sign-ins.</strong> For each device you are signed in on,
					we keep its IP address and browser type, so the session can be
					recognised and misuse can be spotted.
				</p>
				<p>
					<strong>Your domains and addresses.</strong> The domains you add, the
					addresses and aliases you create, their display names and pictures.
				</p>
				<p>
					<strong>Your mail.</strong> Every message your addresses receive, send
					or save as a draft, with its attachments and the folders it is filed
					in.
				</p>
				<p>
					<strong>Sending records.</strong> For each message sent, the time, the
					address it was sent from and how many people it went to. This is how
					sending limits are counted. It does not include the recipients or the
					content.
				</p>
				<p>
					<strong>Server logs.</strong> The mail server and web server keep
					technical logs: IP addresses that connect, sender and recipient
					addresses of mail passing through, and errors. We use them to keep the
					service working and to investigate abuse.
				</p>
			</Section>

			<Section title="How we use it">
				<ul>
					<li>
						To run the service: delivering, storing and showing your mail, and
						signing you in.
					</li>
					<li>
						To keep it safe: filtering spam automatically, enforcing sending
						limits, and stopping abuse.
					</li>
					<li>
						To contact you about your account: sign-up codes, invites, password
						resets, and notices about changes to the service or these policies.
					</li>
				</ul>
				<p>
					We do not use your data for advertising, we do not sell or rent it,
					and we do not send marketing email.
				</p>
				<p>
					Under the GDPR, the legal grounds are: carrying out our agreement with
					you (running the service), our legitimate interest in keeping the
					service secure and free of abuse, and legal obligations where they
					apply.
				</p>
			</Section>

			<Section title="Who can read your mail">
				<p>
					Mail is checked by an automatic spam filter on our server. No person
					reads it as part of that.
				</p>
				<p>
					As with any email host, whoever operates the server has the technical
					ability to reach what is stored on it. We do not read your mail. The
					exceptions are when you ask us to look at a specific problem and give
					permission, or when the law requires us to hand something over.
				</p>
				<p>
					Email itself is not end-to-end encrypted. A message you send is
					readable by the recipient's email provider, and connections between
					mail servers are encrypted only when the other server supports it.
				</p>
			</Section>

			<Section title="Where it is kept and who else is involved">
				<ul>
					<li>
						<strong>Hetzner Online GmbH</strong> (Germany) provides the server
						in Nuremberg that stores the mail, the account database and the
						backups.
					</li>
					<li>
						<strong>Cloudflare, Inc.</strong> runs the DNS for our own domain
						and stores uploaded profile pictures. A profile picture is served
						from a public link, so anyone who has the link can see it. Mail is
						never stored there.
					</li>
					<li>
						<strong>Other email providers.</strong> When you write to someone,
						their provider receives the message, as with all email.
					</li>
				</ul>
				<p>
					We share data with nobody else, unless a court or authority with the
					legal power to do so requires it.
				</p>
			</Section>

			<Section title="Cookies">
				<p>
					When you sign in to the mail app, it sets one cookie that keeps you
					signed in. It is required for the app to work and is not used for
					tracking. This site remembers your light or dark theme choice in your
					browser. There are no advertising or analytics cookies, and nothing is
					loaded from other companies' servers to track you.
				</p>
			</Section>

			<Section title="How long we keep it">
				<ul>
					<li>
						<strong>Mail</strong> stays until you delete it, delete the address
						it belongs to, or close your account.
					</li>
					<li>
						<strong>Account, domains, addresses and sending records</strong>{" "}
						stay while your account exists.
					</li>
					<li>
						<strong>Access requests</strong> from before sign-up opened stay
						until you ask us to remove yours.
					</li>
					<li>
						<strong>Backups</strong> are encrypted and taken every night.
						Deleted data drops out of them as they expire, which takes up to six
						months.
					</li>
				</ul>
			</Section>

			<Section title="How it is protected">
				<ul>
					<li>Connections to the site, the app and the mail server use TLS.</li>
					<li>
						Passwords are stored hashed, and the credentials the app uses to
						open your mailboxes are stored encrypted.
					</li>
					<li>Backups are encrypted before they are written.</li>
					<li>
						Each account's domains, addresses and mail are kept separate from
						every other account's.
					</li>
				</ul>
				<p>
					No system is perfectly secure. If a breach affects your data, we will
					tell you and the relevant authority as the law requires.
				</p>
			</Section>

			<Section title="Your rights">
				<p>You can ask us to:</p>
				<ul>
					<li>tell you what data we hold about you and give you a copy;</li>
					<li>correct anything that is wrong;</li>
					<li>delete your account and its mail;</li>
					<li>stop or limit a particular use of your data.</li>
				</ul>
				<p>
					Write to <Contact /> from the email address on your account. We answer
					within one month. If you are in the EU, the EEA or the UK and think we
					have handled your data wrongly, you can also complain to your data
					protection authority.
				</p>
			</Section>

			<Section title="Other people's data in your mail">
				<p>
					Your mailboxes contain messages from and about other people. You
					decide what is sent, kept and deleted there, so you are responsible
					for that data. We only store and process it on your behalf, as
					described here and in the <Link href="/terms">terms of service</Link>.
				</p>
			</Section>

			<Section title="Children">
				<p>
					{PRODUCT} is not meant for anyone under 16, and we do not knowingly
					hold accounts for them.
				</p>
			</Section>

			<Section title="Changes to this policy">
				<p>
					When this policy changes in a way that matters, we will email the
					address on your account before the change takes effect. The date at
					the top shows when it last changed.
				</p>
			</Section>
		</LegalPage>
	);
}
