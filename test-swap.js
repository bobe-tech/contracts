const { ethers } = require("hardhat");

// PancakeSwap Router V3 ABI (только нужные функции)
const ROUTER_ABI = [
    "function exactInputSingle(tuple(address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) external payable returns (uint256 amountOut)"
];

async function testSwapAnyTokens() {
    // Адреса контрактов на BSC Testnet
    const SMART_ROUTER = "0x1b81D678ffb9C0263b24A97847620C99d213eB14";
    const USDT = "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd";
    const CAKE = "0xFa60D973F7642B748046464e165A65B7323b0DEE"; // Тестовый CAKE токен
    const SWAP_CONTRACT = "0x5030F7CE6D541a0880c3BCf4649B1E2846Ee6b2E"; // Ваш SwapContract
    
    const [signer] = await ethers.getSigners();
    console.log("Using account:", signer.address);
    
    // Подключаемся к контрактам
    const swapContract = await ethers.getContractAt("SwapContract", SWAP_CONTRACT);
    const cakeToken = await ethers.getContractAt("IERC20", CAKE);
    const router = new ethers.Contract(SMART_ROUTER, ROUTER_ABI, signer);
    
    // Количество CAKE для обмена (0.1 CAKE)
    const amountIn = ethers.parseEther("0.1");
    
    // Проверяем баланс CAKE
    const cakeBalance = await cakeToken.balanceOf(signer.address);
    console.log("CAKE balance:", ethers.formatEther(cakeBalance));
    
    if (cakeBalance < amountIn) {
        console.log("Insufficient CAKE balance. Get some from PancakeSwap testnet first.");
        return;
    }
    
    // Апрувим CAKE для SwapContract
    console.log("Approving CAKE...");
    const approveTx = await cakeToken.approve(SWAP_CONTRACT, amountIn);
    await approveTx.wait();
    console.log("Approved!");
    
    // Создаем calldata для PancakeSwap Router
    // Swap CAKE -> USDT
    const swapParams = {
        tokenIn: CAKE,
        tokenOut: USDT,
        fee: 2500, // 0.25% fee tier
        recipient: "0x0000000000000000000000000000000000000002", // funding address placeholder
        amountIn: amountIn,
        amountOutMinimum: 0, // Для теста, в проде нужно рассчитать минимум
        sqrtPriceLimitX96: 0
    };
    
    // Кодируем calldata
    const swapCalldata = router.interface.encodeFunctionData("exactInputSingle", [swapParams]);
    console.log("Swap calldata:", swapCalldata);
    
    // Вызываем swapAnyTokens
    console.log("Calling swapAnyTokens...");
    try {
        const tx = await swapContract.swapAnyTokens(
            CAKE,
            amountIn,
            swapCalldata,
            { value: 0 } // Не отправляем BNB
        );
        
        console.log("Transaction sent:", tx.hash);
        const receipt = await tx.wait();
        console.log("Transaction confirmed!");
        
        // Проверяем события
        const events = receipt.logs;
        console.log("Events:", events);
        
    } catch (error) {
        console.error("Swap failed:", error);
    }
}

// Запуск
testSwapAnyTokens()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });