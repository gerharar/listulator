/** A title up to and with its last space, and its last word: the status chip stands after the last word and never alone (BL-250 in the Preview, BL-256 in a list's header). A one-word title is all tail. */
const lastSpace = (title: string) => title.search(/\s\S*$/)

export const titleLead = (title: string) => title.slice(0, lastSpace(title) + 1)

export const titleTail = (title: string) => title.slice(lastSpace(title) + 1)
