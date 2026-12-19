export type BiographySection = {
  heading: string;
  paragraphs?: string[];
  items?: string[];
};

export type Leader = {
  id: string;
  name: string;
  role: string;
  location?: string;
  introduction: string;
  sections: BiographySection[];
};

export const leaders: Leader[] = [
  {
    id: "ankit-jain-nayak",
    name: "Er. Ankit Jain Nayak",
    role: "Founder & CEO",
    introduction: "Ankit Jain Nayak is a technology professional, data analyst, media entrepreneur, editor and social contributor. His work spans information technology, digital media, journalism, education and entrepreneurship, with a commitment to social awareness and Jain Dharma Prabhavana: the promotion of Jain philosophy and values.",
    sections: [
      {
        heading: "Education",
        items: [
          "High School, 2011: Government Excellence Higher Secondary School, Ambah, District Morena, Madhya Pradesh. Secured second position at Ambah Tehsil level.",
          "Higher Secondary, 2013: Government Excellence Higher Secondary School, Ambah, District Morena, Madhya Pradesh. Passed with First Division.",
          "B.Tech. in Computer Science and Engineering, 2013–2017: Mangalayatan University, Aligarh, Uttar Pradesh. Completed with First Division.",
        ],
      },
      {
        heading: "Professional experience",
        paragraphs: [
          "As a Data Analyst at One MobiKwik Systems Private Limited, Gurugram, he gained six years of corporate experience in data analytics, interpretation, analytical problem solving, reporting and technology driven business processes.",
          "As Founder and Chief Editor of Ahinsa Prabhavana Magazine, Gurugram, Haryana, he has eight years of experience in editorial leadership and media activities. His work includes content development, editorial management, publication and community communication, promoting Jain values, non-violence and spiritual awareness through journalism.",
          "He founded and owns the Ahinsa Prabhavana YouTube Channel, a digital media platform for Jain religious, educational, cultural and social awareness. It promotes Jain Dharma Prabhavana through broadcasting and online communication and hosts religious programmes, spiritual discourses and community activities.",
          "As Founder and CEO of GOBME Media and Events Private Limited, he leads an initiative focused on media, events and related business activities. As Founder and CEO of TheIdealGuru.com, he envisions a digital education and skill development platform connecting education, technology, career counselling, professional development, internships and employment opportunities.",
        ],
      },
      {
        heading: "Awards and recognition, 2026",
        items: [
          "Jain Talent Award 2026: awarded at Hyatt Regency, Ahmedabad, for contributions to Jain media and Jain Dharma Prabhavana, including religious awareness, values and community engagement.",
          "Iconic Achiever Award 2026: conferred by Vocal for Local Promoters LLP in the fields of education and social work.",
        ],
      },
      {
        heading: "Areas of expertise",
        items: [
          "Data analytics and technology; computer science and engineering",
          "Media entrepreneurship; journalism and editorial management; digital media and broadcasting",
          "Education and skill development; business development and strategic planning",
          "Social awareness and community engagement; Jain religious and cultural promotion",
          "Leadership and organizational management",
        ],
      },
      {
        heading: "Vision and future goals",
        paragraphs: [
          "He aims to build a technology driven ecosystem integrating education, media, entrepreneurship and social development. Through TheIdealGuru.com and Ahinsa Prabhavana, he seeks to create meaningful opportunities for knowledge, professional growth, social awareness and Jain values.",
        ],
      },
    ],
  },
  {
    id: "nidhi-tomar",
    name: "Mrs. Nidhi Tomar",
    role: "Co-Founder & Managing Director",
    introduction: "Nidhi Tomar is an educator, technology professional and lifelong learner with an academic background in engineering and technology.",
    sections: [
      {
        heading: "Education and career",
        paragraphs: [
          "She completed her Bachelor of Engineering in 2010 and began her career as a .NET Developer at Elucidate Technology, gaining experience in software development and IT solutions.",
          "From 2013 to 2015 she pursued an M.Tech. while working part time with Onprice, gaining practical experience in PHP, JavaScript and AJAX.",
          "She taught as a faculty member at LIST College from 2015 to 2017. Since 2018 she has been involved in online teaching, specializing in Computer Science and Mathematics, with an emphasis on fundamentals, practical understanding, logical thinking and problem solving.",
        ],
      },
      {
        heading: "Mission",
        paragraphs: [
          "Drawing on industry experience, academic knowledge and teaching expertise, she aims to make learning simple, engaging and effective. Her mission is to empower students with confidence, technical skills and guidance to achieve their academic and professional goals.",
        ],
      },
    ],
  },
  {
    id: "shruti-jain",
    name: "Dr. Shruti Jain",
    role: "Director of Relationship & Management",
    introduction: "Shruti Jain works across classical philosophy, traditional healing and modern literary analysis. A Delhi based Ph.D. scholar in Jain Darshan at Shri Lal Bahadur Shastri National Sanskrit University, she investigates how Jain Acharyas shaped Ayurveda and the relationship between Jainism and traditional medicine. She also serves as a committee member in her department.",
    sections: [
      {
        heading: "Academic background and expertise",
        paragraphs: [
          "She holds an M.A. in English Literature (2023), an M.A./Acharya (2021) and a B.A./Shastri (2019) in Jain Darshan. Her qualifications also include Siddhant Shastri credentials and diplomas in Naturopathy and Ayurveda.",
          "Her languages include Hindi, English, Sanskrit and Prakrit. Her skills include Sanskrit translation, creative writing, critical thinking, public speaking, presentation and computer skills, supporting her work in research, teaching and cross-cultural communication.",
        ],
      },
    ],
  },
  {
    id: "ritesh-jain",
    name: "Dr. Ritesh Jain",
    role: "Director of Academics",
    introduction: "A Harvard Business School alumnus, Dr. Ritesh Jain is a mentor, counsellor, motivational speaker, aptitude trainer and career coach. He hosted live Career Helpline shows on Aaj Tak, Doordarshan and IBN7 and served as Director at T.I.M.E. for 15 years.",
    sections: [
      {
        heading: "Career counselling and teaching",
        paragraphs: [
          "His approach involves parents and teachers in shaping students’ academic and career paths. For 15 years he has conducted All-India Career Counseling Workshops for meritorious students.",
          "He has personally guided over 30,000 undergraduates and 10,000 postgraduates, including 512 IIM students and over 112 learners admitted to Ivy League universities. He has delivered 600+ guest lectures across IITs, NITs, IIMs and institutions around the world.",
          "He conducts entrepreneurship and stress management programmes at universities and schools. His professional journey includes Mascot Systems, I Gate Technologies, Morgan Stanley and T.I.M.E.",
        ],
      },
      {
        heading: "Writing and international work",
        paragraphs: [
          "He has written on career development for The Times of India, The Hindu Business Line and other publications. He has travelled to 20+ countries for academic and professional work and is an active member of MENSA, an international society for individuals scoring in the top 1% of intelligence assessments.",
        ],
      },
    ],
  },
  {
    id: "roshiva-jain",
    name: "Advocate Roshiva Jain",
    role: "Legal Head",
    introduction: "Roshiva Jain is a legal professional with approximately eight years of practice, primarily before the Delhi Courts. She holds an LL.B. from Mangalayatan University and an LL.M. from Amity University.",
    sections: [
      {
        heading: "Responsibilities at The Ideal Guru",
        paragraphs: [
          "Her experience includes litigation, legal research, drafting, vetting, documentation and handling legal matters. As Legal Head, she supports the organization’s legal framework, regulatory compliance, legal interests and strategic growth.",
        ],
        items: [
          "Legal compliance: support compliance with applicable laws, rules, regulations and government policies.",
          "Corporate legal affairs: manage documentation, agreements, contracts, MoUs, partnerships and institutional collaborations.",
          "Website and digital compliance: advise on website policies, privacy, terms and conditions, data protection and digital operations.",
          "Education and employment: support legal compliance for educational programmes, career counselling, internships, recruitment and professional development.",
          "Risk management: identify legal risks and recommend preventive measures.",
          "Legal advisory: guide management and departments on legal matters.",
          "Intellectual property: support protection of the brand, trademarks, copyrights, content and intellectual assets.",
        ],
      },
      {
        heading: "Professional vision",
        paragraphs: ["She aims to strengthen ethical legal practices, transparent policies, regulatory compliance and a secure professional environment, maintaining integrity while providing practical legal solutions and supporting long term growth and credibility."],
      },
    ],
  },
  {
    id: "ranu-jain",
    name: "CA Ranu Jain",
    role: "Auditor",
    introduction: "Ranu Jain is a qualified Chartered Accountant with experience in audit and assurance, direct and indirect taxation, corporate advisory, financial management and regulatory compliance.",
    sections: [
      {
        heading: "Responsibilities at The Ideal Guru",
        paragraphs: ["His knowledge of financial systems and corporate practices supports financial planning, auditing, taxation, accounting standards and organizational governance. As Auditor, he helps maintain financial transparency, accountability and regulatory compliance."],
        items: [
          "Financial auditing: review financial statements, accounts, transactions and records.",
          "Taxation and compliance: support compliance with direct and indirect tax laws.",
          "Internal financial controls: strengthen accounting systems, controls and financial procedures.",
          "Financial management: support budgeting, planning and resource utilization.",
          "Corporate advisory: provide financial guidance for organizational growth and development.",
          "Regulatory compliance: support statutory reporting and financial and regulatory requirements.",
          "Financial transparency: promote accountability, accuracy and transparency in financial operations.",
        ],
      },
      {
        heading: "Professional vision",
        paragraphs: ["His approach focuses on stronger financial systems, internal controls, statutory compliance and practical financial solutions, helping establish a transparent, accountable and sustainable organization."],
      },
    ],
  },
  {
    id: "deepshikha-jain",
    name: "Mrs. Deepshikha Jain",
    role: "Director of Education",
    location: "Mumbai",
    introduction: "As a career counsellor and academic leader, Deepshikha Jain aims to replace students’ anxiety about choosing a path with excitement and a clear plan.",
    sections: [
      {
        heading: "Vision with The Ideal Guru",
        paragraphs: [
          "Her vision brings together classroom learning, hands-on skills, real career opportunities and reassuring guidance for parents. She is committed to building a supportive bridge between academics, real world skills, parental trust and meaningful opportunities.",
          "She seeks to help students and parents feel heard and guided, turning career confusion into clear direction and helping students develop their potential into lifelong achievement.",
        ],
      },
    ],
  },
  {
    id: "ruby-jain",
    name: "Mrs. Ruby Jain",
    role: "Assistant Director of Neuroscience",
    location: "Bangalore",
    introduction: "Ruby Jain is a transformative healer and hypnotherapy practitioner with 3+ years of professional experience in transformational healing. She is a HypnoHealing and PLR therapist, meditation facilitator, NLP coach, and practitioner of international Ho’oponopono and EFT.",
    sections: [
      {
        heading: "Areas of practice",
        paragraphs: [
          "Her practice includes subconscious reprogramming, hypnohealing, NLP techniques, aura cleansing, ancestral healing, emotional detox, inner child healing and manifestation practices. Her structured 21-day transformation programmes are designed to help participants address emotional blocks and recurring patterns and seek confidence, clarity, abundance and emotional freedom.",
        ],
      },
    ],
  },
  {
    id: "alpana-jain",
    name: "Dr. Alpana Manish Jain",
    role: "Director of Health",
    introduction: "Dr. Alpana Manish Jain’s work spans Ayurveda and Panchakarma, acupressure and acupuncture, naturopathy, diet and nutrition, specialized therapies and holistic healthcare. She has provided medical counselling and online healthcare consultations nationally and internationally. Her activities also include motivational speaking, healing, social awareness, anchoring, stage management and literary and cultural work.",
    sections: [
      {
        heading: "Educational qualifications",
        items: [
          "G.A.M.S. (Graduate of Ayurvedic Medicine and Surgery)",
          "D.N.Y.S. (Diploma in Naturopathy and Yoga Science)",
          "D.N.H.E.; postgraduate qualification in Medical Management and Counselling",
          "M.A. in Hindi; M.A. in Political Science",
          "Studies in Ayurveda, Sanskrit and Jainology",
          "C.D. diploma or certificate qualification (exact title to be verified)",
          "Training in singing and instrumental music",
        ],
      },
      {
        heading: "Awards and honours",
        items: [
          "2009: Environment Award",
          "2010: Utkrisht Rachnakar Samman",
          "2019: Ayurveda Alankar Award",
          "2021: Pandit Nathuram Premi Award; Daya Prakash Samman",
          "2022: COVID Warrior Gaurav Award; Tapasvi Ratna Samman",
          "2023: Maharashtra Gaurav Award",
          "2024: International Religious, Health and Social Service – Samaj Ratna Award; Sahitya Shiromani Samman; Sahitya Shilpi Samman",
          "2025: Guru Sakhi Honorary Title",
          "2026: Devi Ahilyabai Holkar Navodaya Sahitya and Daya Samman; Nav Yug Samman",
          "Other honours include Veena Vadini, Shruti Parag and Prithvi Ratna.",
        ],
      },
      {
        heading: "Literary and editorial work",
        items: [
          "Co-editor: Jinagam, Maitrarthi Hans and Mera Rajasthan monthly magazines",
          "Editor: Shri Kailash Mansarovar Yatra and Sehaj Smaran",
          "Medical Editor: Ahinsa Prabhavana monthly magazine",
        ],
        paragraphs: ["Her writing includes independent journalism, research, poetry, stories, songs, plays and Jain Diwali publications. Her work on literature, healthcare awareness, Jain philosophy and social development has appeared in newspapers and magazines."],
      },
      {
        heading: "Social and organizational responsibilities",
        items: [
          "National Cultural Minister, Astha Media International",
          "National Minister, Gau Mata Seva Mahasangh, New Delhi",
          "Vice President, Vidotama Foundation (Women), Nashik",
          "National Convenor, Maharashtra Women’s Organisation",
          "National Secretary, Social Media Foundation, Pune",
          "Publicity and Promotion General Secretary, Jansheva Naitik Kalyan Parishad",
          "National Vice President, Jinagam Panthiya Vidwat Sangh",
          "Founder and Director, Shri Sambhavnath Pathshala, Malegaon, Nashik",
          "District General Secretary, BJP Jain Doctors Forum, Malegaon",
          "National Publicity Secretary, Uttarakhand Digambar Jain Teerth Kshetra Committee",
          "National Secretary, Digambar Jain Vidwat Mahasangh, Hastinapur",
          "Member, Bharatiya Jain Sanghatana, Pune",
          "Member, All India Digambar Jain Vidwat Parishad, Burhanpur",
          "Member, Ayush Medical Association; All India Medical Council, Delhi",
          "National Publicity Secretary, Astha Sahitya and Sanskriti Coordination Group, Jaipur",
          "President, Women’s Literary Forum, Malegaon Branch",
          "President, Women’s Atrocities Eradication Committee, Malegaon",
          "Member, Jain Patrakar Mahasangh",
          "Former Editor, Inner Wheel, Malegaon",
          "Member, Rajnaitik Jain Chetna Manch, Lucknow Chapter Group, Malegaon",
          "Former President, All India Varshiya Digambar Jain Women’s Mahasabha (Avadh Region)",
          "Associated with Jai Jinendra Mahila Mandal, Lucknow, and Digambar Jain Indira Nagar Seva Sansthan, Lucknow",
        ],
      },
      {
        heading: "Social service and media",
        paragraphs: [
          "She has organized more than 2,000 free medical camps and delivered approximately 30–40 lectures and awareness programmes for senior citizens. She has conducted workshops on Ahimsa and forgiveness and delivered medical, spiritual, educational and social awareness lectures for women.",
          "Her programmes in schools and colleges cover health, spirituality, social awareness, Ahimsa, yoga and personality development. She has spoken on All India Radio (Akashvani), participated in Doordarshan programmes and delivered talks through various media platforms.",
        ],
      },
      {
        heading: "Published books",
        items: [
          "Maa (Mother)",
          "Meri Jeevan Yatra (My Life Journey)",
          "Madhumeh Ki Panchakarma Chikitsa (Panchakarma Treatment for Diabetes)",
          "Sandhivat Ki Panchakarma Chikitsa (Panchakarma Treatment for Arthritis)",
          "Other literary and healthcare related publications",
        ],
      },
    ],
  },
];
