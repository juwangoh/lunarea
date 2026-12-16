// L 12/16 ?local=1 브라우저 엔진용 node:http 대역: 브라우저 Worker에서는 서버를 띄우지 않는다(api 함수만 부른다)
export default { createServer() { throw new Error('브라우저 엔진에서는 서버를 띄우지 않습니다') } }
