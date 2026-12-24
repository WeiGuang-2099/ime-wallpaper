// 试打的几句话。前一行和正在写的半句都是九个字左右，候选框的左上角才能对着正在打的拼音，和真的打字一样。
export interface Sample {
  readonly name: string;
  readonly previous: string;
  readonly before: string;
  readonly pinyin: string;
  /** 最多备九个，每页几个就用前几个。 */
  readonly words: readonly string[];
}

export type SampleId = 'hello' | 'cat' | 'sentence' | 'three' | 'one';

export const SAMPLES: Readonly<Record<SampleId, Sample>> = {
  hello: {
    name: '你好',
    previous: '楼上新搬来一家，带着个四五岁的小孩。',
    before: '他进门先说了一声：',
    pinyin: "ni'hao",
    words: ['你好', '拟好', '你', '尼', '泥', '逆', '呢', '妮', '腻'],
  },
  cat: {
    name: '可爱猫猫',
    previous: '雨下了一整天，哪儿也没去。',
    before: '朋友圈又有人晒她的',
    pinyin: "ke'ai'mao'mao",
    words: ['可爱猫猫', '可爱', '可爱吗', '柯哀', '可', '克', '科', '棵', '颗'],
  },
  sentence: {
    name: '今天晚上一起吃饭吗',
    previous: '地铁上人挤人，手机都拿不出来。',
    before: '刚下班，想问问你们',
    pinyin: "jin'tian'wan'shang'yi'qi'chi'fan'ma",
    words: ['今天晚上一起吃饭吗', '今天晚上', '今天', '金田', '今', '进', '近', '尽', '紧'],
  },
  three: {
    name: '好的',
    previous: '图发过去了，封面用的第二张。',
    before: '老板问能不能改，回',
    pinyin: "hao'de",
    words: ['好的', '号', '耗'],
  },
  one: {
    name: '嗯',
    previous: '奶奶打电话来，说院子里的柿子熟了。',
    before: '她问我吃了没，我说',
    pinyin: 'en',
    words: ['嗯'],
  },
};

export const wordsOf = (id: SampleId, perPage: number): readonly string[] => SAMPLES[id].words.slice(0, perPage);

/** 每个候选几个字。 */
export const lengthsOf = (words: readonly string[]): number[] => words.map((w) => [...w].length);
