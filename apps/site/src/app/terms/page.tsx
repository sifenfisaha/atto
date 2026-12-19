import type { Metadata } from "next";
import Link from "next/link";

import { Contact, LegalPage, Section } from "@/components/legal";
import { LEGAL, PRODUCT } from "@/config";

export const metadata: Metadata = {
	title: "Terms of service",
	description: `The rules for using ${PRODUCT}: your account, your domains and mail, acceptable use, and what happens when you leave.`,
	alternates: { canonical: "/terms" },
};

export default function TermsPage() {
	return (
		<LegalPage
			title="Terms of service"
			intro={
				<p>
					These terms are the agreement between you and {LEGAL.operator}, who
					operates {PRODUCT} ("we", "us"). By creating an account or using{" "}
					{PRODUCT} you agree to them. If you do not agree, do not use the
					service.
				</p>
			}
		>
			<Section title="The service">
				<p>
					{PRODUCT} hosts email for domains you already own. You add DNS records
					that route a domain's mail to our server, create addresses on it, and
					read and send mail in the browser.
				</p>
				<p>
					{PRODUCT} is in beta. Features can change, be added or be removed, and
					parts of it may not work as intended. Some things a finished email
					service has are not built yet; the home page lists them.
				</p>
			</Section>

			<Section title="Your account">
				<ul>
					<li>
						Anyone can sign up. We email a code to the address you sign up with,
						and the account works once you enter it. Use an address you control.
					</li>
					<li>
						You must be at least 16 years old and able to enter into this
						agreement.
					</li>
					<li>
						Keep your password secret. You are responsible for everything done
						through your account, including by anyone you share the login with.
					</li>
					<li>
						Tell us straight away at <Contact /> if you think someone else has
						got into your account.
					</li>
				</ul>
			</Section>

			<Section title="Your domains">
				<p>
					You may only add a domain you control, and you prove that by
					publishing a DNS record. The domain stays registered with your
					registrar; nothing is transferred to us. Renewing the domain and
					keeping its DNS records correct is your responsibility. If the records
					are removed or the domain lapses, mail for it stops arriving.
				</p>
			</Section>

			<Section title="Your mail">
				<p>
					The mail you send, receive and store is yours. We do not claim any
					rights over it. You give us permission to store, transmit, filter and
					back it up, only as far as that is needed to run the service for you.
				</p>
				<p>
					How we handle personal data is described in the{" "}
					<Link href="/privacy">privacy policy</Link>.
				</p>
			</Section>

			<Section title="Acceptable use">
				<p>
					Every customer sends from the same mail server, so one person's abuse
					harms delivery for everyone. You must not use {PRODUCT} to:
				</p>
				<ul>
					<li>
						send spam, newsletters, marketing campaigns or any bulk or automated
						mail, or write to bought, rented or scraped lists;
					</li>
					<li>
						send phishing, malware, scams, or mail that pretends to come from
						someone else;
					</li>
					<li>harass or threaten anyone, or send or store anything illegal;</li>
					<li>
						break into, probe or overload the service, or get around its limits;
					</li>
					<li>resell the service or offer it to others as your own.</li>
				</ul>
				<p>
					{PRODUCT} is for conversations between people. To report abuse coming
					from an address hosted here, write to <Contact />.
				</p>
			</Section>

			<Section title="Limits">
				<p>
					Each plan limits the number of domains and addresses, the storage per
					address, and how many people an address and a workspace can write to
					in a day. New workspaces start with lower sending limits for their
					first week. The current limits are shown on the home page and in the
					app, and we may change them.
				</p>
			</Section>

			<Section title="Suspension and closing your account">
				<p>
					We may suspend a workspace that breaks these terms, puts the service
					or other customers at risk, or that the law requires us to act on. A
					suspended workspace can still read its mail but cannot send or add
					anything. Where we can, we will tell you why and give you the chance
					to put it right. For serious or repeated abuse we may close the
					account.
				</p>
				<p>
					You can stop using {PRODUCT} at any time. Removing your DNS records
					stops mail arriving here. To close your account and delete its data,
					write to <Contact /> from the account's email address. Deleting an
					address deletes its mail from the server, and this cannot be undone.
					Copies remain in encrypted backups until those expire, which takes up
					to six months.
				</p>
				<p>
					If we ever shut the service down, we will give you at least 30 days'
					notice by email so that you can move your mail elsewhere.
				</p>
			</Section>

			<Section title="Price">
				<p>
					{PRODUCT} is free during the beta, with no card needed. Paid plans
					will come later. We will announce the prices before they apply, and
					you will be able to leave before you are charged anything.
				</p>
			</Section>

			<Section title="Availability, delivery and backups">
				<ul>
					<li>
						We work to keep {PRODUCT} running, but we do not promise that it
						will always be available or free of errors, and there is no uptime
						guarantee during the beta.
					</li>
					<li>
						We cannot promise that a message you send will be accepted by the
						recipient's provider or that it will reach their inbox rather than
						their spam folder. Other providers make that decision.
					</li>
					<li>
						Mail is checked by an automatic spam filter, which can make mistakes
						in both directions.
					</li>
					<li>
						We back the server up every night, but backups exist to recover the
						service after a failure, not to restore individual messages you
						delete. Keep your own copy of anything you cannot afford to lose.
					</li>
				</ul>
			</Section>

			<Section title="Liability">
				<p>
					The service is provided as it is. As far as the law allows, we give no
					warranties about it, and we are not liable for indirect or
					consequential losses, lost profits, or lost or undelivered mail.
				</p>
				<p>
					Nothing in these terms limits liability that cannot be limited by law,
					or takes away rights you have as a consumer under the law of the
					country you live in.
				</p>
			</Section>

			<Section title="Changes to these terms">
				<p>
					We may update these terms as the service changes. When a change
					matters, we will email the address on your account before it takes
					effect. If you keep using {PRODUCT} after that, you accept the new
					terms. The date at the top shows when they last changed.
				</p>
			</Section>

			<Section title="Contact">
				<p>
					Questions about these terms, support requests and abuse reports all go
					to <Contact />.
				</p>
			</Section>
		</LegalPage>
	);
}
