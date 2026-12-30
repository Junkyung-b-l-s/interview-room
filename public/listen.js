// Downmix at the input. Only memory belonging to the current response is used.
class Listen extends AudioWorkletProcessor {
  constructor(){
    super()
    this.block = new Float32Array(2048)
    this.used = 0
  }
  process(inputs){
    const input=inputs[0]?.[0]
    if(!input)return true
    for(let i=0;i<input.length;i++){
      this.block[this.used++]=input[i]
      if(this.used===this.block.length){
        this.port.postMessage(this.block,[this.block.buffer])
        this.block=new Float32Array(2048)
        this.used=0
      }
    }
    return true
  }
}
registerProcessor("interview-capture",Listen)
