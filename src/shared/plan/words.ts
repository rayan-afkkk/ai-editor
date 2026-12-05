/** Lower-case word with surrounding punctuation stripped ("Um," -> "um"). */
export function norm(text: string): string {
  return text
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'erm', 'er', 'err', 'hmm', 'hm', 'mm', 'mmm', 'ah', 'eh'])

export function isFiller(text: string): boolean {
  return FILLERS.has(norm(text))
}

const STOP = new Set(
  (
    'a an the and or but so if then than that this these those to of in on at by for with from as is are was were be been being ' +
    'am do does did have has had i me my mine you your yours he him his she her it its we us our they them their what which who whom ' +
    'there here when where why how all any some just very really also not no yes can could would should will shall may might must ' +
    'okay ok like get got go going gonna wanna kind sort thing things one about into out up down over again more most much such only ' +
    "own same too s t don't im i'm it's that's you're we're they're can't won't didn't doesn't isn't"
  ).split(' ')
)

export function isStopword(text: string): boolean {
  return STOP.has(norm(text))
}

export function endsSentence(text: string): boolean {
  return /[.!?…۔]["')\]]?$/.test(text.trim())
}

export function isNumberish(text: string): boolean {
  const n = norm(text)
  return /\d/.test(n) || NUMBER_WORDS.has(n)
}

const NUMBER_WORDS = new Set([
  'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'twenty', 'thirty',
  'forty', 'fifty', 'hundred', 'thousand', 'million', 'billion', 'percent'
])
