export type DocumentBlock = {kind:'heading'|'paragraph'|'list'|'table'|'image';text?:string;level?:number;items?:string[];rows?:string[][];fileId?:string};
// Parse a small document syntax into text nodes, never HTML or executable URLs.
export function documentBlocks(source:string):DocumentBlock[]{
 const lines=source.replace(/\r\n/g,'\n').split('\n'),blocks:DocumentBlock[]=[];
 const cells=(line:string)=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
 for(let i=0;i<lines.length;){
  const line=lines[i]!.trim();if(!line){i++;continue;}
  const image=/^!\[([^\]]*)\]\(attachment:([0-9]{17,19})\)$/.exec(line);
  if(image){blocks.push({kind:'image',text:image[1],fileId:image[2]});i++;continue;}
  const heading=/^(#{1,3})\s+(.+)$/.exec(line);
  if(heading){blocks.push({kind:'heading',level:heading[1]!.length,text:heading[2]});i++;continue;}
  if(line.includes('|')&&lines[i+1]&&/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1]!)){
   const rows=[cells(line)];i+=2;while(i<lines.length&&lines[i]!.trim().includes('|')){rows.push(cells(lines[i]!));i++;}blocks.push({kind:'table',rows});continue;
  }
  if(/^[-*]\s/.test(line)){const items:string[]=[];while(i<lines.length&&/^\s*[-*]\s/.test(lines[i]!)){items.push(lines[i]!.replace(/^\s*[-*]\s/,''));i++;}blocks.push({kind:'list',items});continue;}
  blocks.push({kind:'paragraph',text:lines[i]});i++;
 }
 return blocks;
}
