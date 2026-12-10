// The text of the public trust pages: /privacy, /terms and /parents. Edit the words here; LegalView only lays them out.
// Every statement must stay true to what the code does today. Before you change a fact, read the code that it describes
// (apps/server/src/index.ts, progress.ts, bq.ts, store.ts, live.ts, devapi.ts; apps/web/src/lib/firebase.ts, api.ts).
// docs/legal/README.md lists the gaps against Indian law and the questions for a lawyer.
//
// A section body is a list of blocks: a string is a paragraph, an array of strings is a bulleted list.
// [PLACEHOLDER] marks a fact that only the company can fill in.

export type LegalPageId = 'privacy' | 'terms' | 'parents';
export type LegalBlock = string | string[];
export type LegalSection = { id: string; heading: string; body: LegalBlock[] };
export type LegalPage = { id: LegalPageId; path: string; title: string; navLabel: string; updated: string; intro: string; sections: LegalSection[] };

const CONTACT = '[PLACEHOLDER: contact email]';
const ENTITY = '[PLACEHOLDER: legal entity name]';

export const LEGAL_PAGES: Record<LegalPageId, LegalPage> = {
  privacy: {
    id: 'privacy',
    path: '/privacy',
    title: 'Privacy policy',
    navLabel: 'Privacy',
    updated: '19 November 2026',
    intro: 'This page tells you what Unfold collects, why, where it goes, how long we keep it and how you can delete it. It describes the app as it works today, including the parts that we still have to improve.',
    sections: [
      {
        id: 'who',
        heading: 'Who we are',
        body: [
          `Unfold is run by ${ENTITY}, [PLACEHOLDER: registered address], India. In this policy, "we" means this company.`,
          `To ask a question about your data, or to ask us to delete it, write to ${CONTACT}.`,
        ],
      },
      {
        id: 'short',
        heading: 'The short version',
        body: [[
          'The app keeps the photos of the pages that you scan, and the lessons that it makes from them.',
          'The app keeps a record of your learning: which lessons you open, your quiz answers, and the words of the questions that you ask the tutor.',
          'The microphone stays off until you choose "Use my voice". When you talk to the voice tutor, your voice goes to Google\'s Gemini service so that it can answer. Our server does not save the recording.',
          'You can see what we keep and delete all of it yourself, on the page "Your data" (/settings/data).',
          'If you sign in with Google, we keep your name, email address and profile picture.',
          'The app shows no advertisements, and we do not sell your data.',
          'Anyone who has the link to a lesson or a story film can open it.',
        ]],
      },
      {
        id: 'collect',
        heading: 'What we collect and why',
        body: [
          'Page photos. When you scan a page or choose a photo, the app sends the photo to our server. Our AI (computer software that reads and writes) uses it to make the lesson. We keep the photo with the lesson, so that the lesson can show the page again later.',
          'Lessons. We keep each lesson: its text, its pictures, the tutor\'s recorded narration, and the result of our checks against the page.',
          'A device number. If you do not sign in, the app makes a random number and saves it in your browser (the "local storage" of the browser). It lets the app link the lessons that you make on this device. It does not contain your name.',
          'A daily count. If you do not sign in, you can make 3 lessons a day. To count them, we turn your internet address into a code with a one-way formula, and we keep that code with the count for the day. We do not keep the internet address itself for this count.',
          'Your Google account. If you sign in with Google, we receive your name, email address, profile picture and a Google account number. We keep them, with the date of your first and your last visit.',
          'Your learning activity. When you use a lesson, the app records events: you opened a lesson, you reached a step, how long you stayed, a question that you asked the tutor, a quiz answer, and a quiz score. A question event keeps the words of your question (up to 300 characters). A quiz answer event keeps the question, the answer that you chose and the right answer. Each event also keeps a short description of your browser and device. We record these events for every reader, signed in or not. We use them to show your progress page and to improve the lessons.',
          'Progress. If you are signed in, we also keep a summary for each lesson that you opened: steps reached, time spent, questions asked and your best quiz score. The progress page uses an AI model to write three suggestions from this summary.',
          'Stories, short videos and chapter films. You must sign in to make these. We keep the photos and PDF files that you upload, and the films that we make from them.',
          'Reports of mistakes. When you use "Report a mistake", we keep what you chose, your note, the lesson or film, the step you were on, and the account number or device number that the app already uses for you. We do not keep your name, email address or internet address with a report.',
          'Searches and typed questions. The words that you type into the search box, into the "ask the page" box on the homepage, or as a question to the tutor go to Google\'s Gemini service. It helps to understand them, and it checks that they suit a school app for children. If the check finds that a typed question is not safe for children or is clearly not about learning, the app does not answer it and shows a short message instead. The check is automatic and can be wrong.',
          'Technical measurements. While a lesson runs, the app sends measurements to us, for example how smoothly the camera followed the page and whether the tutor started. These measurements include a short description of your browser.',
        ],
      },
      {
        id: 'voice',
        heading: 'The voice tutor and the microphone',
        body: [
          'The tutor can listen through the microphone of your device, so that you can interrupt it and ask a question. The first time on a device, before your browser asks for permission, the app explains this and lets you choose "Use my voice" or "I will type". The microphone turns on by itself at the start of a lesson only after you chose "Use my voice" on that device. If you chose "I will type", or turned on "Type your questions" in the accessibility settings, the microphone stays off until you press Ask.',
          'The sound goes from your device through our server to Google\'s Gemini Live service, while you speak. Gemini Live answers with speech and with a written copy of what you and the tutor said. Our server does not save the sound.',
          'What we keep of a question. When you stop speaking, the app keeps the written copy of your question, up to 300 characters, as a learning event. The event also keeps the time, the lesson\'s number, title and subject, your account number or your device number, and a short description of your browser. If you are signed in, your progress also counts how many questions you asked in each lesson. A question that you type is kept in the same way, unless the safety check holds it back.',
          'If you say nothing and type nothing for about three minutes, the tutor stops listening and turns the microphone off. A conversation with the tutor also ends after 30 minutes. Press Ask to start again.',
          'When you talk to a character after a story film, the sound goes to Gemini Live in the same way. The app does not keep the words of that conversation.',
        ],
      },
      {
        id: 'analytics',
        heading: 'Google Analytics for Firebase',
        body: [
          'When it is turned on in our configuration, the app also sends learning events to Google Analytics for Firebase. These events include the event name (for example "lesson opened"), the lesson number, the subject and the quiz value. Firebase also collects information about your device and your visit. This happens for every reader, including children.',
          'We know that this conflicts with Indian rules for children\'s data. See the section "Children" below.',
        ],
      },
      {
        id: 'sharing',
        heading: 'Who can see what you make',
        body: [[
          'A lesson has its own link. Anyone who has the link can open the lesson and the photo of the page.',
          'A story film also has its own link. When someone else scans a page of the same story, the app shows them the same film. This saves time and cost, but it means that a story film is shared with other readers.',
          'Your library, your progress page, your videos and your list of stories are visible only to you when you are signed in.',
        ]],
      },
      {
        id: 'processors',
        heading: 'Services that handle your data for us',
        body: [
          'We use Google services to run the app. Google handles the data only to run these services for us.',
          [
            'Gemini on Vertex AI (Google Cloud): reads the page photos, makes the lessons, the quizzes, the films and the progress suggestions, and runs the voice tutor.',
            'Cloud Run: runs our server.',
            'Firestore: keeps lessons, stories, progress, accounts and daily counts.',
            'Cloud Storage: keeps photos, pictures, sound and video.',
            'BigQuery: keeps the learning events.',
            'Firebase Authentication: handles sign-in with Google. Firebase Analytics: see above.',
          ],
          'Where the data is processed. BigQuery keeps the learning events in Mumbai, India. The voice tutor runs in Google\'s us-central1 region, in the United States. Other Gemini requests use Google\'s "global" service, which can process data outside India. Firestore and Cloud Storage keep data in [PLACEHOLDER: confirm the region of the Firestore database and the storage bucket].',
          'If a learning app or a school website includes Unfold in its own pages, that app sends us the page photos. It can also send us its own reference for the student. The lessons then belong to that app\'s account with us. The privacy policy of that app also applies.',
        ],
      },
      {
        id: 'children',
        heading: 'Children',
        body: [
          'Unfold is made for engineering students and college learners. Under the Digital Personal Data Protection Act, 2023, anyone under 18 is a child. The law asks a service to get verifiable consent from a parent before it handles a child\'s personal data. It also forbids tracking, behavioural monitoring and targeted advertising directed at children.',
          'Today the app does not do all of this. It does not ask a reader\'s age. It does not ask a parent for consent. It records learning activity and, when turned on, sends events to Firebase Analytics for every reader. We are telling you this so that you can decide. Until the app has a parental consent step, we ask that a parent or a teacher sets up the account for a child and stays with a young child while they use it.',
          'The app shows no advertisements. Children cannot chat with other people in the app, and they have no public profile.',
        ],
      },
      {
        id: 'keep',
        heading: 'How long we keep data',
        body: [
          'We have not yet set fixed periods. Today we keep lessons, photos, films, accounts, progress, learning events and daily counts until they are deleted. We will publish retention periods on this page. [PLACEHOLDER: retention periods]',
        ],
      },
      {
        id: 'delete',
        heading: 'How to delete your data',
        body: [
          'Open "Your data" (/settings/data). You can also find it in the account menu and at the top of this page. It shows what we keep and has one button to delete it.',
          'If you are signed in, "Delete everything" deletes:',
          [
            'your lessons, with their page photos, pictures, sound and short video files;',
            'your short videos and chapter films, with the photos and PDF files that you sent;',
            'the story films that you made, with every file made from your pages. Other readers who had a link to one of these films can no longer open it. A story film that we show on our homepage stays there, but your account is removed from it;',
            'your progress, your profile (class and role) and your account details (name, email address, picture);',
            'your learning events, including the words of your questions, and your daily counts;',
            'your Google sign-in record with us, when our server is allowed to remove it. The page tells you if it could not.',
          ],
          'It also deletes the lessons made on the same device before you signed in. Reports of mistakes that you sent stay, so that we can fix the lessons, but your account number is removed from them.',
          'Some things wait or stay. Learning events from the last hour or two are in a queue at Google BigQuery that cannot be changed at once; our server deletes them as soon as it can, usually within a few hours. Events that Google Analytics for Firebase received, and our server logs, are not deleted by the button. If you use the developer platform, your API keys and the lessons made with them stay until you revoke the keys.',
          'If you are not signed in, the same page deletes the lessons and learning events made under this device\'s number and clears what the app keeps in this browser. You can also delete single items in your Library: a lesson, a short video, a chapter film or a story.',
          `If something goes wrong, write to ${CONTACT} from the email address of your account and tell us what to delete.`,
        ],
      },
      {
        id: 'rights',
        heading: 'Your rights and complaints',
        body: [
          'You can ask us what data we keep about you, ask us to correct it, and ask us to delete it. A parent can do this for a child.',
          'Grievance officer: [PLACEHOLDER: name], [PLACEHOLDER: email], [PLACEHOLDER: postal address]. If you are not satisfied with our answer, you can complain to the Data Protection Board of India.',
        ],
      },
      {
        id: 'security',
        heading: 'Security',
        body: [
          'Our server checks the sign-in token from Google on every request that needs an account. We keep developer API keys only as a one-way code (a hash), not as the key itself. Lesson links are long random numbers that are hard to guess. But anyone who has a link can open it, so share links with care.',
        ],
      },
      {
        id: 'changes',
        heading: 'Changes to this policy',
        body: [
          'When we change this policy, we change the date at the top of this page. If a change affects how we use data that we already have, we will tell signed-in readers in the app before the change takes effect.',
        ],
      },
    ],
  },

  terms: {
    id: 'terms',
    path: '/terms',
    title: 'Terms of use',
    navLabel: 'Terms',
    updated: '19 November 2026',
    intro: 'These terms are the rules for using Unfold. By using the app, you agree to them. If you are under 18, a parent or guardian must read and agree to them for you.',
    sections: [
      {
        id: 'who',
        heading: 'Who we are',
        body: [`Unfold is run by ${ENTITY}, [PLACEHOLDER: registered address], India. You can write to us at ${CONTACT}.`],
      },
      {
        id: 'service',
        heading: 'What the app does',
        body: [
          'You point a phone at a page of a school book, or you choose a photo of a page. Our AI makes a lesson from that page: a moving picture on the page, a voice tutor and a short quiz. Pages of stories can become short films. Signed-in readers can also make short videos from a page and films from a chapter.',
          'The app is free. To keep it free for everyone, it has daily limits. Today they are:',
          [
            '3 lessons a day without an account, and 60 a day with an account.',
            '10 short videos, 4 chapter films and 2 stories a day with an account.',
          ],
          'We can change these limits.',
        ],
      },
      {
        id: 'ai',
        heading: 'The AI can make mistakes',
        body: [
          'Before a lesson is shown, our software checks its numbers and its words against the page. A small badge on the lesson shows the result of the check. These checks are automatic. A person does not review each lesson. So a lesson, a quiz or the tutor can still be wrong.',
          'Use Unfold to help you learn, not in place of your textbook and your teacher. If a lesson and the book disagree, trust the book and tell us about the mistake.',
        ],
      },
      {
        id: 'content',
        heading: 'Pages and files that you send',
        body: [
          'Send only pages and files that you have the right to use, for example a page of your own school book.',
          'Do not send photos of people, personal documents, or anything that is unlawful, hateful or unsafe for children.',
          'You keep any rights that you have in what you send. You allow us to store it, to use it to make your lessons and films, and to show the result to anyone who has its link. For a story film, you also allow us to show the film to other readers who scan the same story.',
        ],
      },
      {
        id: 'books',
        heading: 'Textbooks and copyright',
        body: [
          'Textbook pages and their content belong to their publishers and authors. Unfold is not made by, or connected with, NCERT or any textbook publisher. When we show a publisher\'s pages, we do so with credit to the publisher and a link to its website.',
          'Our lessons, pictures, narration and films are our own work, made for the page. If you think that something in the app uses your work without permission, write to us. We will look at it and remove it if needed.',
        ],
      },
      {
        id: 'rules',
        heading: 'Rules for using the app',
        body: [[
          'Do not try to get around the daily limits, for example with many accounts or automatic scripts.',
          'Do not copy the app or its lessons in bulk, and do not attack or overload our servers.',
          'Do not use the voice tutor or the story characters to say or ask for anything harmful.',
          'Developers who use our API or the embed must also follow the developer documentation at /developers and keep their secret keys secret.',
        ]],
      },
      {
        id: 'account',
        heading: 'Your account',
        body: [
          'You sign in with a Google account. You are responsible for what happens in your account. We can stop an account that breaks these terms. You can stop using the app at any time, and you can delete your account and your data yourself on the page "Your data" (see the privacy policy).',
        ],
      },
      {
        id: 'warranty',
        heading: 'No guarantee',
        body: [
          'We provide the app as it is. We try to keep it working and correct, but we cannot promise that it will always be available or free of errors. To the extent that the law allows, we are not liable for loss that comes from the use of the app. [PLACEHOLDER: liability wording to be reviewed by a lawyer]',
        ],
      },
      {
        id: 'law',
        heading: 'Law and disputes',
        body: ['These terms follow the laws of India. Courts in [PLACEHOLDER: city] decide any dispute.'],
      },
      {
        id: 'changes',
        heading: 'Changes to these terms',
        body: ['When we change these terms, we change the date at the top of this page. If you keep using the app after a change, the new terms apply.'],
      },
    ],
  },

  parents: {
    id: 'parents',
    path: '/parents',
    title: 'For parents and teachers',
    navLabel: 'Parents',
    updated: '19 November 2026',
    intro: 'This note tells you what Unfold does, what a child can and cannot do in it, how we check the AI, and what to do if something goes wrong.',
    sections: [
      {
        id: 'what',
        heading: 'What it does',
        body: [
          'A child points a phone or tablet at a page of a school book. In about 15 seconds, the diagram on the page starts to move. A voice tutor explains the page step by step, and the child can take a short quiz made from the page.',
          'For a page of a story, the app can show a short film of the story. After the film, the child can talk to a character from the story.',
          'Nothing is made in advance. Our AI makes every lesson from the page that the camera sees. The AI is Google\'s Gemini.',
        ],
      },
      {
        id: 'can',
        heading: 'What a child can do',
        body: [[
          'Without an account: scan up to 3 pages a day, watch and hear the lessons, talk to the tutor, and take the quizzes.',
          'With a Google account: scan more pages, keep a library of lessons, see a progress page, and make short videos, chapter films and story films.',
          'Talk to the tutor by voice. The tutor answers only from the page, in short and simple sentences.',
          'Open a lesson or a film from a link that someone shares.',
        ]],
      },
      {
        id: 'cannot',
        heading: 'What a child cannot do',
        body: [[
          'Chat with other people. The app has no messages, comments or friends.',
          'Make a public profile. Other readers cannot see a child\'s name or library.',
          'See advertisements or buy anything. The app is free and has no advertisements.',
        ]],
      },
      {
        id: 'know',
        heading: 'Things to know',
        body: [[
          'The first time on a device, the app explains the microphone and asks "Use my voice" or "I will type". The microphone turns on by itself only after "Use my voice". The sound goes to Google\'s Gemini service in the United States so that the tutor can answer. We do not save the sound, but we keep the words of the child\'s questions to the tutor (up to 300 characters each). The tutor stops listening after about three minutes of quiet.',
          'Typed questions and searches pass an automatic check that holds back what is not safe for children. The check can be wrong, and a spoken question cannot be checked before the tutor hears it.',
          'We keep the photos of the scanned pages. Anyone who has the link to a lesson can see the lesson and the photo. Make sure that a photo shows only the book page, not a face or a name.',
          'A story film is shared: another reader who scans the same story page sees the same film.',
          'The app records learning activity for every reader, and it can send events to Google Analytics for Firebase. The app does not ask for a child\'s age, and it does not yet ask a parent for consent. The privacy policy explains this.',
        ]],
      },
      {
        id: 'checked',
        heading: 'How we check the AI',
        body: [
          'Before a lesson is shown, a separate AI check compares it with the page. It solves the page\'s own examples again and compares the answers. It also checks that the narration says only what the page says. Where the check finds a mismatch, the software corrects the formula or rewrites the narration. A small round badge at the top of the lesson shows the result. Tap it to see each check.',
          'The tutor gets instructions to answer only from the page, to keep answers short and safe for children, and to say so when a question goes beyond the page. It can change the moving picture only through fixed controls, and it must describe only what the picture really shows.',
          'For a story film, another AI check watches the film and scores it, for safety among other things. It asks for weak shots to be made again. Story characters are told to be gentle and to bring the talk back to the story if a child says something personal or unsafe.',
          'These checks are automatic. A person does not review each lesson or film before a child sees it. So mistakes are still possible.',
        ],
      },
      {
        id: 'report',
        heading: 'How to report a mistake',
        body: [
          'Every lesson and every story film has a "Report a mistake" button: a small flag at the top of the screen. Choose what is wrong (a wrong fact or number, a drawing in the wrong place, the voice said something wrong, not suitable for children, or something else), add a short note if you like, and send it. The report keeps the step that was on the screen.',
          'We keep the report with the lesson or film. The people who run Unfold read the reports and fix or remove what is wrong. A report that a lesson or a film which every reader can open is not suitable for children is flagged to us at once.',
          `You can also write to ${CONTACT}. Include the link of the lesson or film (it starts with /x/ or /story/). If a lesson and the textbook disagree, the textbook is right.`,
        ],
      },
      {
        id: 'delete',
        heading: 'How to delete a child\'s data',
        body: [
          'Open "Your data" (/settings/data), or "Your data" in the account menu. "Delete everything" deletes the child\'s lessons, films, videos, progress, profile, account details and learning events. Without an account, the same page deletes what was made on that device.',
          'A few things wait or stay, for example the newest learning events for a few hours. The privacy policy lists them.',
        ],
      },
      {
        id: 'tips',
        heading: 'Tips for using it with a child',
        body: [[
          'Set up the Google account yourself, and stay near a young child while they use the app.',
          'Use the app in a quiet place, so that the microphone hears only the child.',
          'Ask the child to point the camera only at the book page.',
          'Talk about the lesson afterwards, with the book open.',
        ]],
      },
    ],
  },
};

export const LEGAL_ORDER: LegalPageId[] = ['parents', 'privacy', 'terms'];
