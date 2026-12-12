export interface ClipPlayer {volume:number;play():void;remove():void;addListener(event:string,callback:(status:{didJustFinish?:boolean})=>void):{remove():void}}
/** One cancellable audio chain. Essential narration is bundled, never fetched or synthesized. */
export class AudioDirector{
 private epoch=0;private player:ClipPlayer|null=null;private listener:{remove():void}|null=null;private timer:ReturnType<typeof setTimeout>|undefined;
 constructor(private create:(clip:string)=>ClipPlayer){}
 cancel(){this.epoch++;if(this.timer)clearTimeout(this.timer);this.listener?.remove();this.listener=null;this.player?.remove();this.player=null;}
 play(clips:string[],volume:number,done:()=>void,failed:(error:Error)=>void){
  this.cancel();const epoch=this.epoch;
  const next=(index:number)=>{
   if(epoch!==this.epoch)return;
   if(index===clips.length){done();return;}
   try{
    const player=this.create(clips[index]);this.player=player;player.volume=volume;
    this.listener=player.addListener('playbackStatusUpdate',status=>{
     if(!status.didJustFinish||epoch!==this.epoch||this.player!==player)return;
     if(this.timer)clearTimeout(this.timer);this.listener?.remove();this.listener=null;player.remove();this.player=null;next(index+1);
    });
    this.timer=setTimeout(()=>{if(epoch!==this.epoch)return;this.cancel();failed(new Error('Audio could not finish. Continuing with on-screen instructions.'));},['normal','reverse','pyramid_rotation','demo'].includes(clips[index])?8500:1600);
    player.play();
   }catch(e){this.cancel();failed(e instanceof Error?e:new Error(String(e)));}
  };next(0);
 }
}
