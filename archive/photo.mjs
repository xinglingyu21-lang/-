// Recognize the paired large-number rows in the two-column overview. Read only the left column.
function spans(flags){
 const result=[];let start=-1;
 for(let i=0;i<=flags.length;i++){
   if(flags[i]&&start<0)start=i;
   if(!flags[i]&&start>=0){result.push([start,i]);start=-1;}
 }
 return result;
}
function sample(test,x,y,w,h){
 const a=[];for(let j=0;j<24;j++)for(let i=0;i<16;i++)a.push(+test(x+Math.floor((i+.5)*w/16),y+Math.floor((j+.5)*h/24)));
 return a;
}
function templates(){
 const out=[],c=document.createElement('canvas');c.width=80;c.height=90;const g=c.getContext('2d');
 for(const font of ['Arial','system-ui','sans-serif'])for(const weight of [600,700,800])for(let d=0;d<10;d++){
   g.clearRect(0,0,80,90);g.font=weight+' 70px '+font;g.fillText(String(d),4,74);
   const pix=g.getImageData(0,0,80,90).data,ink=(x,y)=>pix[4*(80*y+x)+3]>125;
   let l=80,t=90,r=0,b=0;for(let y=0;y<90;y++)for(let x=0;x<80;x++)if(ink(x,y)){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
   out.push([d,sample(ink,l,t,r-l+1,b-t+1)]);
 }return out;
}
export async function readPhoto(file){
 const url=URL.createObjectURL(file),img=new Image();
 try{
  img.src=url;await img.decode();
  const c=document.createElement('canvas'),w=c.width=720,h=c.height=Math.round(img.height*w/img.width);
  if(h<250||h>3500)throw Error('请使用「我的学习」页面的竖屏截图');
  const g=c.getContext('2d');g.drawImage(img,0,0,w,h);const p=g.getImageData(0,0,w,h).data;
  const lib=templates();
  for(const dark of [false,true]){
   const ink=(x,y)=>{const k=4*(y*w+x),a=p[k],b=p[k+1],c=p[k+2];return Math.max(a,b,c)-Math.min(a,b,c)<45&&(dark?Math.min(a,b,c)>190:Math.max(a,b,c)<115);};
   const lines=spans(Array.from({length:h},(_,y)=>{let l=0,r=0;for(let x=90;x<315;x++){l+=ink(x,y);r+=ink(x+349,y);}return l>=2&&r>=2;})).filter(([a,b])=>b-a>=24&&b-a<=43);
   function digits(t,b,offset){
    const left=90+offset, flags=Array.from({length:225},(_,i)=>{for(let y=t;y<b;y++)if(ink(left+i,y))return true;return false;});
    let end=0,str='';
    for(const [l,r] of spans(flags)){
     if(!str&&l>30||str&&l-end>9)break;
     if(r-l<5||r-l>33)break;
     const a=sample(ink,left+l,t,r-l,b-t);let best=Infinity,number;
     for(const [d,pat] of lib){let err=0;for(let i=0;i<a.length;i++)err+=Math.abs(a[i]-pat[i]);if(err<best){best=err;number=d;}}
     if(best>a.length*.25)return null;
     str+=number;end=r;
    }return str&&str.length<=6?Number(str):null;
   }
   for(let i=1;i<lines.length;i++){
    const [t,b]=lines[i],[pt,pb]=lines[i-1];if(t-pt<90||t-pt>185)continue;
    const total=digits(pt,pb,0),minutes=digits(t,b,0);
    if(total!=null&&minutes!=null&&minutes<=1440&&digits(pt,pb,349)!=null&&digits(t,b,349)!=null)return {total,minutes};
   }
  }
  throw Error('未能可靠识别，请对照图片填写两项数字');
 }finally{URL.revokeObjectURL(url);}
}
