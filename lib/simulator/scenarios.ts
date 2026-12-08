import type { Climate, UserAction } from './contracts';

export const SCENARIO_IDS = ['feeling-ignored', 'feeling-anxious', 'meeting-family', 'sharing-a-win', 'dealing-with-an-ex', 'needing-time-alone'] as const;
export type ScenarioId = typeof SCENARIO_IDS[number];
export const DEFAULT_SCENARIO: ScenarioId = 'feeling-ignored';
type FourPrompts = readonly [string, string, string, string];
export type Scenario = {
  id: ScenarioId; title: string; description: string; situation: string; goal: string;
  partnerFocus: string; opening: string; initialClimate: Climate;
  quiz: {
    opening: readonly { id: UserAction; text: string }[];
    listened: string; concern: string; questions: FourPrompts; boundaries: FourPrompts;
  };
};
const ignoredChoices = [
  { id: 'open', text: 'I missed hearing from you. What happened this week, and what contact feels realistic for both of us?' },
  { id: 'boundary', text: 'I understand work is busy. I need reliable communication; if you need space, please tell me instead of disappearing.' },
  { id: 'appease', text: 'It’s fine. I’ll stop bringing it up so you don’t have to worry about me.' },
  { id: 'avoid', text: 'I don’t want to talk about this right now. Let’s leave it.' },
  { id: 'attack', text: 'You always have an excuse. If you cared about me, you would make time.' },
  { id: 'separate', text: 'This pattern isn’t working for me. I want to end the relationship respectfully.' },
] as const;
export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'feeling-ignored', title: 'Feeling Ignored', description: 'Talk about silence, missed messages and the contact you each need.',
    situation: 'You have felt ignored after several days of sparse replies. You want to discuss what happened and what you each need.',
    goal: 'Ask for reliable communication without assuming silence tells the whole story.',
    partnerFocus: 'Work overload has reduced Alex’s replies. Alex cares but initially mistakes the concern for an accusation of not doing enough. A sustainable contact plan can help; instant availability is not realistic.',
    opening: 'I know I barely replied this week. Work has been a lot. When you said you felt ignored, it sounded like nothing I do is enough. Can we talk about this?',
    initialClimate: { trust: 50, communication: 40, tension: 55, repair: 45 },
    quiz: { opening: ignoredChoices, listened: 'You’ve heard how the silence affected me.', concern: 'my need for contact',
      questions: ['What is one realistic way we could stay in contact?', 'What do you need from me, and what can you offer in return?', 'Is there a concrete next step we can both agree to?', 'Is there one workable change here, or are our needs still too different?'],
      boundaries: ['I need a clear answer about what you can manage.', 'I’m willing to be flexible about timing, but not to pretend the silence is fine.', 'I need us to name what will change, rather than repeat the same reassurance.', 'If we cannot find a workable change, I need to reconsider what I can accept.'],
    },
  },
  {
    id: 'feeling-anxious', title: 'Feeling Anxious', description: 'Ask for reassurance while respecting uncertainty and each other’s limits.',
    situation: 'A change of plans has left you feeling unsettled. You want reassurance from Alex, who is tired after a demanding day.',
    goal: 'Explain the support you need without treating worry as proof or demanding constant reassurance.',
    partnerFocus: 'Alex wants to help but tends to offer quick practical fixes and gets overwhelmed by repeated demands for certainty. Alex can listen for a bounded amount of time and make a small support plan. Do not diagnose, shame anxious feelings, promise certainty, or act as a therapist.',
    opening: 'You’ve asked a few times whether we’re okay. We are, but I’m tired and I don’t know what else to say. What would help you feel heard right now?',
    initialClimate: { trust: 55, communication: 45, tension: 60, repair: 50 },
    quiz: {
      opening: [
        { id: 'open', text: 'The changed plans left me worried. I know that feeling isn’t proof something is wrong. Could you listen for a few minutes?' },
        { id: 'boundary', text: 'I’m not asking you to fix the feeling, but I need us to talk without dismissing it. Can we choose a time that works?' },
        { id: 'appease', text: 'Forget it. I’ll say I’m fine so you don’t have to deal with my feelings.' },
        { id: 'avoid', text: 'I’d rather pretend I never asked and change the subject.' },
        { id: 'attack', text: 'If you cared, you would keep reassuring me until I felt completely certain.' },
        { id: 'separate', text: 'I have decided to end our relationship. I don’t want to continue it.' },
      ], listened: 'You’ve heard that I’m worried, not making an accusation.', concern: 'my request for reassurance',
      questions: ['Could you listen for five minutes before we decide what might help?', 'What support feels manageable for you tonight, and what can I do for myself?', 'Could we agree on one check-in instead of repeating the same reassurance?', 'What would help us handle this uncertainty without either of us feeling responsible for everything?'],
      boundaries: ['I need my feelings acknowledged without asking you to guarantee the future.', 'I can accept a limit on your time; I still need a respectful response.', 'I need us to distinguish a request for support from a demand for certainty.', 'I won’t keep pushing tonight, but I need us to agree when we can revisit this.'],
    },
  },
  {
    id: 'meeting-family', title: 'Meeting Your Partner’s Family', description: 'Find your voice when a family-table conversation becomes uncomfortable.',
    situation: 'At dinner with Alex’s family, a relative made a personal joke at your expense. Alex laughed along. You are speaking privately with Alex afterward, not role-playing the whole family.',
    goal: 'Describe the impact, discuss family loyalties and agree on support without demanding a public confrontation.',
    partnerFocus: 'Alex values family harmony and initially explains away a relative’s intrusive joke as normal teasing. Alex can understand the impact and offer specific support next time, but may struggle to challenge family publicly. Do not stereotype family roles or cultures. Do not speak as the relative or make the family’s approval the measure of success.',
    opening: 'Dinner seemed to go well until you got quiet. That joke is just how my family teases people. Did something happen that I missed?',
    initialClimate: { trust: 50, communication: 40, tension: 55, repair: 45 },
    quiz: {
      opening: [
        { id: 'open', text: 'I felt exposed by that joke, especially when you laughed. Can I explain what landed badly for me?' },
        { id: 'boundary', text: 'I’m happy to get to know your family, but personal jokes about me aren’t okay. I need your support with that.' },
        { id: 'appease', text: 'I’ll just laugh along next time, even if it hurts. I don’t want to upset your family.' },
        { id: 'avoid', text: 'Let’s pretend dinner was fine and never talk about what happened.' },
        { id: 'attack', text: 'Your whole family is awful, and you’re just like them.' },
        { id: 'separate', text: 'I have decided to end our relationship. I don’t want to keep dating.' },
      ], listened: 'You’ve heard why the dinner-table joke hurt.', concern: 'my comfort around your family',
      questions: ['What could you say next time to support me without escalating the whole dinner?', 'Could we agree on a quiet signal if a family conversation becomes uncomfortable?', 'How can we address the comment while still giving your family a chance to understand?', 'What is a realistic plan for the next visit if the same boundary is crossed?'],
      boundaries: ['I need you to take the impact seriously, even if your family intended a joke.', 'I’m willing to visit again, but not to laugh along with personal remarks.', 'I need to be able to leave an uncomfortable conversation without being blamed for spoiling dinner.', 'If the comments continue, I need to shorten visits until we have a workable plan.'],
    },
  },
  {
    id: 'sharing-a-win', title: 'Sharing a Win', description: 'Share good news and ask for the kind of celebration that matters to you.',
    situation: 'You have shared a personal achievement you worked hard for. Alex gave a brief response while distracted, and you want to share the moment more fully.',
    goal: 'Make room for joy and different celebration styles without turning a missed cue into an invented crisis.',
    partnerFocus: 'Alex is proud but distracted and not naturally expressive about achievements. Alex may ask practical questions too soon. Alex can become curious, put distractions aside and celebrate in a genuine, modest way. Do not fabricate jealousy, diagnose insecurity, manufacture a fight or insist that every positive interaction needs repair. A shared moment of recognition or an agreed way to celebrate can be meaningful completion.',
    opening: 'Oh, you got it? That’s great. Sorry, I was finishing something—tell me what happened. Is it a big deal for you?',
    initialClimate: { trust: 65, communication: 55, tension: 20, repair: 60 },
    quiz: {
      opening: [
        { id: 'open', text: 'It is a big deal to me. I worked hard for this, and I’d love to tell you the story.' },
        { id: 'boundary', text: 'I’d like a few minutes of your attention for this. If now is a bad time, can we pick a time to celebrate?' },
        { id: 'appease', text: 'It probably isn’t worth making a fuss about. I’ll stop talking about it.' },
        { id: 'avoid', text: 'Let’s change the subject instead of talking about what this meant to me.' },
        { id: 'attack', text: 'You never care about my achievements. You just want everything to be about you.' },
        { id: 'separate', text: 'I have decided to end our relationship. I no longer want to be your partner.' },
      ], listened: 'You’ve heard why this achievement matters to me.', concern: 'my wish to share this good news',
      questions: ['Could I tell you the part of this achievement I’m proudest of?', 'What would be a way to celebrate that feels natural for both of us?', 'Could we put distractions aside and enjoy this moment together?', 'Can we agree how to make space for each other’s good news next time?'],
      boundaries: ['I need a little attention, not a dramatic reaction.', 'I’m comfortable celebrating differently, but I don’t want to minimise what this means to me.', 'I need us to make space for joy as well as difficult conversations.', 'If now is still a bad time, I’d like us to choose a real time to reconnect.'],
    },
  },
  {
    id: 'dealing-with-an-ex', title: 'Dealing with an Ex', description: 'Talk about contact with an ex while balancing trust, privacy and boundaries.',
    situation: 'Alex mentioned an unexpected message from an ex about collecting an old belonging. You want to discuss what feels respectful in your current relationship. You are talking to Alex, not to the ex.',
    goal: 'Ask for clarity and mutual boundaries without assuming betrayal or demanding surveillance.',
    partnerFocus: 'Alex disclosed a logistical message voluntarily and values privacy and autonomy. Accusations can trigger defensiveness, but Alex can clarify the practical contact and agree mutual boundaries. Contact with an ex is not evidence of cheating. Do not invent an affair, encourage phone searches, isolation or control, or imply the user must tolerate secrecy or inappropriate behaviour.',
    opening: 'My ex messaged about picking up a box they left ages ago. I told you because I don’t want it to feel hidden, but you seem upset. What’s on your mind?',
    initialClimate: { trust: 55, communication: 45, tension: 50, repair: 50 },
    quiz: {
      opening: [
        { id: 'open', text: 'Thanks for telling me. I felt unsettled, and I’d like to understand what the contact involves before I assume anything.' },
        { id: 'boundary', text: 'I respect your privacy. I’d like us to agree on boundaries around contact with exes that apply equally to both of us.' },
        { id: 'appease', text: 'Do whatever you want. I’ll pretend I have no feelings about it.' },
        { id: 'avoid', text: 'Let’s ignore this rather than talk about what either of us is comfortable with.' },
        { id: 'attack', text: 'If you have nothing to hide, give me your phone and stop talking to anyone I dislike.' },
        { id: 'separate', text: 'I have decided to end our relationship. I want us to part respectfully.' },
      ], listened: 'You’ve heard that I want clarity without assuming betrayal.', concern: 'my questions about contact with an ex',
      questions: ['What needs to happen to return the box, and what contact do you expect afterward?', 'What boundary would feel respectful if either of us heard from an ex?', 'How can we be transparent without turning privacy into a test of loyalty?', 'Can we agree on a practical handover and how to raise any future concerns?'],
      boundaries: ['I need honest context, not access to every private conversation.', 'I can respect logistical contact and still ask us to discuss romantic or secretive contact.', 'I need boundaries that apply to both of us rather than rules one person imposes.', 'If our expectations stay incompatible, I need to think about what I can accept.'],
    },
  },
  {
    id: 'needing-time-alone', title: 'Needing Time Alone', description: 'Ask for personal space without confusing it with rejection or a breakup.',
    situation: 'After a busy week, you want an evening alone. Alex had hoped to spend that time together and feels disappointed.',
    goal: 'Protect time to recharge while acknowledging disappointment and discussing reconnection.',
    partnerFocus: 'Alex values shared time and can initially take a request for space personally. Alex can express disappointment without claiming ownership of the user’s time, and can negotiate a later connection. The user does not have to earn permission to be alone. An evening apart, a pause or leaving the conversation is never itself a breakup.',
    opening: 'I was looking forward to tonight, but now you want to be alone? I’m disappointed. Are you asking for a quiet evening, or is something wrong between us?',
    initialClimate: { trust: 55, communication: 45, tension: 45, repair: 50 },
    quiz: {
      opening: [
        { id: 'open', text: 'I want a quiet evening to recharge, not to leave you. I understand you were looking forward to seeing me.' },
        { id: 'boundary', text: 'I need tonight to myself. I care about us, and I’d like to talk about another time to connect.' },
        { id: 'appease', text: 'I’ll cancel my time alone so you won’t be disappointed, even though I’m exhausted.' },
        { id: 'avoid', text: 'I’d rather stop answering than explain that I want an evening to myself.' },
        { id: 'attack', text: 'You’re too needy. I shouldn’t have to care how you feel about this.' },
        { id: 'separate', text: 'I have decided to end our relationship. This is more than wanting an evening alone.' },
      ], listened: 'You’ve heard that I need time alone, not a breakup.', concern: 'my need for personal space',
      questions: ['What would help us acknowledge your disappointment while keeping my evening alone?', 'Could we choose another time together rather than debate whether I’m allowed to recharge?', 'How can we make requests for alone time clearer next time?', 'Can we agree on reconnection without treating tonight apart as rejection?'],
      boundaries: ['I need my choice to spend tonight alone to be respected.', 'I can care about your disappointment without changing my need to rest.', 'I need us to avoid making alone time a test of love.', 'I’m going to take tonight to recharge. We can return to this when we both have more space.'],
    },
  },
];
export function isScenarioId(value: unknown): value is ScenarioId {
  return typeof value === 'string' && SCENARIO_IDS.includes(value as ScenarioId);
}
export function getScenario(id?: string): Scenario {
  const scenario = SCENARIOS.find(item => item.id === (id === undefined ? DEFAULT_SCENARIO : id));
  if (!scenario) throw Error('Unknown scenario');
  return scenario;
}
