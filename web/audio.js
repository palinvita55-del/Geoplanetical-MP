// Press to talk. No microphone is opened on session start or on receipt.
function roomAudio({room,send,announce},channel,muted){
    let ctx=null,held=0,stream=null,source=null,processor=null,epoch=0;
    const playAt=new Map();
    function audio(){
        if(!ctx)ctx=new AudioContext();
        if(ctx.state==='suspended')void ctx.resume();
        return ctx;
    }
    function stop(){
        held=0;epoch++;
        if(processor){processor.onaudioprocess=null;processor.disconnect();processor=null}
        source?.disconnect();source=null;
        stream?.getTracks().forEach(t=>t.stop());stream=null;
    }
    function beep(){
        try{
            const a=audio(),o=a.createOscillator(),gain=a.createGain();
            o.frequency.value=720;gain.gain.setValueAtTime(.055,a.currentTime);
            gain.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.14);
            o.connect(gain);gain.connect(a.destination);o.start();o.stop(a.currentTime+.15);
        }catch{}
    }
    async function talk(){
        if(held||!room().link)return;
        const id=++epoch,scope=channel();held=id;
        try{
            const a=audio();
            const input=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
            if(held!==id||!room().link){input.getTracks().forEach(t=>t.stop());return}
            stream=input;
            source=a.createMediaStreamSource(stream);processor=a.createScriptProcessor(8192,1,1);
            processor.onaudioprocess=e=>{
                if(held!==id||!room().link||scope!==channel())return stop();
                const data=e.inputBuffer.getChannelData(0),step=a.sampleRate/16000;
                const bytes=new Int16Array(Math.floor(data.length/step));
                for(let j=0;j<bytes.length;j++)bytes[j]=Math.max(-32767,Math.min(32767,data[Math.floor(j*step)]*32767));
                send({kind:'lobby',action:'voice',channel:scope,audio:btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)))});
            };
            source.connect(processor);processor.connect(a.destination);
        }catch{stop();announce('Микрофон недоступен. Проверьте разрешение на запись звука для игры.')}
    }
    function play(m){
        if(!room().link||m.id===room().self||muted(m.id)||typeof m.audio!=='string'||m.audio.length>34000)return;
        try{
            const a=audio(),pcm=new Int16Array(Uint8Array.from(atob(m.audio),x=>x.charCodeAt(0)).buffer);
            const buf=a.createBuffer(1,pcm.length,16000);
            buf.copyToChannel(Float32Array.from(pcm,x=>x/32768),0);
            const t=Math.max(a.currentTime+.02,playAt.get(m.id)||0);
            if(t-a.currentTime>.8)return;
            const source=a.createBufferSource();source.buffer=buf;source.connect(a.destination);source.start(t);playAt.set(m.id,t+buf.duration);
        }catch{}
    }
    window.addEventListener('blur',stop);
    return {talk,stop,beep,play};
}
