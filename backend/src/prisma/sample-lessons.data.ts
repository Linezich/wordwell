/** Small, original A1 course used by the opt-in local lesson seed. */
export const sampleLessonChapters = [
  {
    key: "introductions", title: "Meeting people", description: "Introduce yourself and use the verb be.",
    lessons: [
      {
        key: "introduce-yourself", title: "Say hello and introduce yourself", description: "Start a short conversation and exchange names.",
        text: "When you meet someone, you can begin with Hello or Hi. Hello works in most situations. Hi is more informal. In the morning, Good morning is another friendly greeting.\n\nTo introduce yourself, say My name is Sara or I’m Sara. To ask for another person’s name, say What’s your name? After they answer, you can say Nice to meet you. They may reply Nice to meet you too.\n\nHere is a short conversation:\nA: Hello. I’m Sara. What’s your name?\nB: Hi, Sara. My name is Daniel.\nA: Nice to meet you, Daniel.\nB: Nice to meet you too.\n\nRead the conversation aloud. Then introduce yourself using your own name. You do not need to copy the names in the example.",
        rules: ["Use My name is + your name, or I’m + your name: My name is Sara. I’m Sara.", "What’s is the short form of What is. Ask What’s your name? to learn someone’s name."],
        questions: [],
      },
      {
        key: "be", title: "I am, you are, she is", description: "Use be to describe a person or say where they are from.",
        text: "The verb be connects a person or thing to information about it. We use it for names, descriptions, and places of origin: I am Sara. She is a teacher. They are from Canada.\n\nThe form changes with the subject. Use am with I. Use is with he, she, or it. Use are with you, we, or they. Notice that you are works when you speak to one person or several people.\n\nIn conversation, short forms are common: I’m tired. You’re early. She’s a student. We’re ready. The meaning stays the same.\n\nTo make a negative sentence, put not after be: I am not tired. He is not a teacher. They are not late. Read these examples aloud, then describe yourself with two sentences using be.",
        rules: ["I am; he/she/it is; you/we/they are.", "Put not after am, is, or are to make a negative: We are not late."],
        questions: [
          { prompt: "Choose the complete sentence.", options: ["She is a student.", "She are a student.", "She am a student.", "She a student."], correctIndex: 0 },
          { prompt: "Complete: We ___ ready.", options: ["is", "am", "are", "be"], correctIndex: 2 },
        ],
      },
    ],
  },
  {
    key: "everyday-things", title: "Everyday things", description: "Talk about one object or several objects around you.",
    lessons: [
      {
        key: "a-an", title: "A book, an apple", description: "Choose a or an before a singular countable noun.",
        text: "A and an are small words that we put before a singular countable noun when we do not mean one specific item. If you say I need a pen, you mean one pen; you are not naming a particular pen.\n\nUse a before a consonant sound: a book, a chair, a teacher. Use an before a vowel sound: an apple, an egg, an umbrella. The sound is what matters. For example, we say an hour because the h is silent.\n\nA word between the article and the noun can change the choice: a bag, but an old bag. Listen to the first sound directly after the article.\n\nDo not use a or an with plural nouns: I have books, not I have a books. Look around your room. Name three individual objects, choosing a or an for each one.",
        rules: ["Use a before a consonant sound and an before a vowel sound: a desk, an orange.", "A/an means one item. Do not use a/an before a plural noun: books, not a books."],
        questions: [
          { prompt: "Complete: I have ___ umbrella.", options: ["a", "an", "some", "two"], correctIndex: 1 },
          { prompt: "Which phrase is correct?", options: ["an chair", "a apples", "a egg", "an old book"], correctIndex: 3 },
        ],
      },
      {
        key: "this-that", title: "This, that, these, those", description: "Point to things near you and farther away.",
        text: "Use this and these for things that are near you. This refers to one thing: This is my bag. These refers to more than one thing: These are my books.\n\nUse that and those for things that are farther away. That refers to one thing: That is your bus. Those refers to more than one thing: Those are your shoes.\n\nMatch the verb to the number. Say This is and That is for one thing. Say These are and Those are for several things. The noun is usually plural after these or those: these pens, those chairs.\n\nImagine a pen in your hand and two chairs across the room. You can say This is a pen and Those are chairs. Now choose objects near you and farther away, and make two sentences of your own.",
        rules: ["Near: this + singular, these + plural. Farther away: that + singular, those + plural.", "Use is with this/that and are with these/those: These are my keys."],
        questions: [
          { prompt: "Two books are next to you. Complete: ___ are my books.", options: ["This", "That", "These", "It"], correctIndex: 2 },
          { prompt: "One bus is far away. Which sentence fits?", options: ["These are my bus.", "That is my bus.", "Those is my bus.", "This are my bus."], correctIndex: 1 },
        ],
      },
    ],
  },
  {
    key: "daily-routines", title: "Daily routines", description: "Describe habits and ask about someone’s day.",
    lessons: [
      {
        key: "present-simple", title: "Talk about your routine", description: "Use the present simple for repeated activities.",
        text: "Use the present simple to describe habits and repeated activities. I walk to work means that walking to work is part of your routine. It does not have to be happening at this exact moment.\n\nWith I, you, we, and they, use the base verb: I work. You study. We cook. They play. With he, she, and it, add -s or -es: He works. She studies. It starts.\n\nSome common spelling patterns are useful. Add -es to watch and go: watches, goes. If a verb ends in a consonant plus y, change y to ies: study becomes studies. The verb have changes to has.\n\nWords such as every day, on Mondays, and usually help show that an activity repeats: I study every day. She usually walks to work. Write two sentences about your own routine, then one about a friend.",
        rules: ["I/you/we/they + base verb: They work. He/she/it + -s/-es: She works.", "Common forms: go → goes, watch → watches, study → studies, have → has."],
        questions: [
          { prompt: "Complete: He ___ English every day.", options: ["study", "studying", "studies", "are study"], correctIndex: 2 },
          { prompt: "Which sentence describes a routine correctly?", options: ["They walks to school.", "She go to work.", "We studies every day.", "I cook on Sundays."], correctIndex: 3 },
        ],
      },
      {
        key: "do-does", title: "Ask with do and does", description: "Ask simple questions about habits and routines.",
        text: "To ask a yes/no question about a routine, use do or does before the subject. Use do with I, you, we, or they: Do you work here? Do they like tea?\n\nUse does with he, she, or it: Does she work here? Does he like tea? After does, the main verb stays in its base form. Say Does she work?, not Does she works?\n\nFor a short answer, use the same helper: Yes, I do. No, I don’t. Yes, she does. No, she doesn’t. You do not need to repeat the whole question.\n\nYou can put a question word before do or does: Where do you live? What does he study? When do they start work? These questions ask for information rather than only yes or no. Think of three questions you could ask a new classmate about their routine.",
        rules: ["Do + I/you/we/they + base verb? Does + he/she/it + base verb?", "After does, do not add -s to the main verb: Does he play?, not Does he plays?"],
        questions: [
          { prompt: "Choose the correct question.", options: ["Does she work here?", "Does she works here?", "Do she work here?", "She does works here?"], correctIndex: 0 },
          { prompt: "Complete: ___ they like tea?", options: ["Does", "Is", "Are", "Do"], correctIndex: 3 },
        ],
      },
    ],
  },
] as const;
